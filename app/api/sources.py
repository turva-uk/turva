"""Supplier sources: upload, list, read, withdraw and download the original.

Every route makes its authorisation decision through the shared access
services in `app/safetyfiles/access.py`, and writes only through
`app/safetyfiles/sources.py` (ADR 0003). Listing and reading follow the
file's own read rule; uploading, withdrawing and downloading the original
need a current member of the file's team, so an organisation administrator
with no named authority is refused (rejected case 4).
"""

from __future__ import annotations

import re

from django.conf import settings
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.parsers import MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response

from app.api.serializers import (
    AssessmentWriteSerializer,
    CommitSerializer,
    EvidenceText,
    SafetyFileSerializer,
    StrictWriteSerializer,
    narrative_parts,
    refuse_two_narratives,
)
from app.api.views import RepositoryView
from app.safetyfiles.access import can_edit, read_evidence, visible_to
from app.safetyfiles.sources import (
    PagePictureError,
    SourceDetails,
    add_supplier_source,
    download_original,
    originals_available,
    preview_extraction,
    read_supplier_document,
    read_supplier_page,
    read_supplier_pages,
    read_supplier_picture,
    record_extraction,
    record_supplier_decision,
    takes_uploads,
    withdraw_supplier_source,
)
from safety_file.errors import (
    DuplicateSourceError,
    OriginalMismatchError,
    RefusedDownloadError,
    SupplierClashError,
    UnacceptableDocumentError,
    UnknownSourceError,
    ValidationError,
)
from safety_file.models import HAZARD_STATUSES, Hazard
from safety_file.repository import ReviewStatus, SafetyFileRepository
from safety_file.sources import effective_decisions
from safety_file.sources.intake import check_size
from safety_file.sources.models import DECISIONS

HEAD = r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$"
SOURCE_ID = re.compile(r"^SRC-[0-9]{3}$")
EXTRACTION_ID = re.compile(r"^EXT-[0-9]{3}$")


class OriginalSerializer(serializers.Serializer):
    media_type = serializers.CharField(read_only=True)
    size_bytes = serializers.IntegerField(read_only=True)
    sha256 = serializers.CharField(read_only=True)
    supplied_filename = serializers.CharField(read_only=True)


class SourceSerializer(serializers.Serializer):
    """What Turva recorded about a supplier document. Never the document itself."""

    id = serializers.CharField(read_only=True)
    status = serializers.CharField(read_only=True)
    title = serializers.CharField(read_only=True)
    supplier = serializers.CharField(read_only=True)
    supplier_reference = serializers.CharField(read_only=True)
    supplier_version = serializers.CharField(read_only=True)
    supplier_date = serializers.DateField(read_only=True, allow_null=True)
    original = OriginalSerializer(read_only=True)
    supersedes = serializers.CharField(read_only=True, allow_null=True)
    superseded_by = serializers.CharField(read_only=True, allow_null=True)
    withdrawn_reason = serializers.CharField(read_only=True)
    original_available = serializers.SerializerMethodField()

    def get_original_available(self, source) -> bool | None:
        # Absent from the context, as after an upload, it is not claimed.
        return self.context.get("available", {}).get(source.id)


class SourceUploadSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)
    file = serializers.FileField(allow_empty_file=False)
    title = serializers.CharField(max_length=200)
    supplier = serializers.CharField(max_length=200)
    supplier_reference = serializers.CharField(max_length=100, allow_blank=True, default="")
    supplier_version = serializers.CharField(max_length=50, allow_blank=True, default="")
    supplier_date = serializers.DateField(required=False, allow_null=True, default=None)
    no_patient_data = serializers.BooleanField()
    supersedes = serializers.RegexField(r"^SRC-[0-9]{3}$", required=False, allow_null=True)
    confirm_clash = serializers.BooleanField(default=False)


class SourceWithdrawSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)
    reason = serializers.CharField(max_length=2000)


class ColumnMapField(serializers.DictField):
    """Which column feeds each field: a column number from 0, or null for none."""

    def __init__(self, **kwargs):
        super().__init__(child=serializers.IntegerField(min_value=0, allow_null=True), **kwargs)


class ExtractionPreviewSerializer(StrictWriteSerializer):
    column_map = ColumnMapField(required=False)


class ExtractionRecordSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)
    column_map = ColumnMapField()


class OriginalRequestSerializer(StrictWriteSerializer):
    version = serializers.RegexField(HEAD)


class PromotedHazardSerializer(StrictWriteSerializer):
    """The hazard a CSO writes from a supplier item: their own words and scores.

    Nothing here defaults to the supplier's values (rejected case 9): the
    scores are required, so a promotion without them is refused.
    """

    title = EvidenceText(max_length=200)
    status = serializers.ChoiceField(choices=HAZARD_STATUSES, default="open")
    owner = serializers.EmailField()
    cause = EvidenceText()
    effect = EvidenceText()
    harm = EvidenceText()
    justification = EvidenceText(allow_blank=True, required=False)
    body = serializers.CharField(allow_blank=True, required=False, trim_whitespace=False)
    narrative = narrative_parts()
    initial = AssessmentWriteSerializer()
    # A hazard brought in from a supplier is open, and may wait for its
    # residual assessment until this deployment's mitigations are in place.
    residual = AssessmentWriteSerializer(allow_null=True)

    def validate(self, attrs):
        refuse_two_narratives(attrs)
        return attrs


class DecisionSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)
    item = serializers.RegexField(r"^[CU]-[0-9]{3}$")
    decision = serializers.ChoiceField(choices=DECISIONS)
    reason = EvidenceText(allow_blank=True, required=False, max_length=4000)
    hazard = serializers.RegexField(r"^HAZ-[0-9]{3}$", required=False)
    hazards = serializers.ListField(
        child=serializers.RegexField(r"^HAZ-[0-9]{3}$"), required=False, max_length=50
    )
    new_hazard = PromotedHazardSerializer(required=False)

    def validate_decision(self, value: str) -> str:
        # Layout rule 15: an acknowledgement already in a review is still
        # read, but Turva no longer records one.
        if value == "acknowledged":
            raise serializers.ValidationError(
                "An acknowledgement is no longer recorded. Add the item's hazards to the log, "
                "link it to hazards already there, or leave it out with a reason."
            )
        return value


def _source_id(source_id: str) -> str:
    if not SOURCE_ID.fullmatch(source_id):
        raise Http404
    return source_id


class SourceRouteView(RepositoryView):
    """Refusals the storage layer raises, as answers a page can show."""

    def handle_exception(self, exc):
        if isinstance(exc, UnacceptableDocumentError):
            # `refused_because`, a name no form field uses: a page shows each
            # key beside the field of the same name.
            return Response({"file": [str(exc)], "refused_because": exc.reason}, status=400)
        if isinstance(exc, DuplicateSourceError):
            return Response({"detail": str(exc), "existing": [exc.existing]}, status=409)
        if isinstance(exc, SupplierClashError):
            # As an error on `confirm_clash`, not a bare `detail`, so a page
            # can offer the confirmation rather than report a conflict.
            return Response(
                {"confirm_clash": [str(exc)], "existing": exc.existing},
                status=409,
            )
        if isinstance(exc, UnknownSourceError):
            # Not found, as for any other record, not a refused request.
            return Response({"detail": str(exc)}, status=404)
        if isinstance(exc, ValidationError):
            return Response({"non_field_errors": [str(exc)]}, status=400)
        return super().handle_exception(exc)


class SourceListView(SourceRouteView):
    parser_classes = [MultiPartParser]

    def get(self, request: Request, slug: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        with read_evidence(safety_file, request.user) as repository:
            sources = repository.sources() if repository.supports_sources else []
            editable = can_edit(safety_file, request.user, repository)

            return Response(
                {
                    "safety_file": SafetyFileSerializer(safety_file).data,
                    "can_edit": editable,
                    # Whether the upload would be accepted, so a page offers
                    # it only then: a file without a team refuses it.
                    "can_upload": editable and takes_uploads(repository),
                    "sources": SourceSerializer(
                        sources,
                        many=True,
                        context={"available": originals_available(repository, sources)},
                    ).data,
                    "head_sha": repository.head_sha,
                }
            )

    def post(self, request: Request, slug: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        serializer = SourceUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        upload = values["file"]
        # Before reading: an oversized upload is never held whole in memory.
        check_size(upload.size or 0, max_bytes=settings.SUPPLIER_UPLOAD_MAX_BYTES)

        source, head = add_supplier_source(
            safety_file,
            request.user,
            upload.read(),
            SourceDetails(
                title=values["title"],
                supplier=values["supplier"],
                supplier_reference=values["supplier_reference"],
                supplier_version=values["supplier_version"],
                supplier_date=values["supplier_date"],
            ),
            supplied_filename=upload.name or "",
            expected_head=values["expected_head"],
            no_patient_data=values["no_patient_data"],
            supersedes=values.get("supersedes"),
            confirm_clash=values["confirm_clash"],
        )
        return Response({"source": SourceSerializer(source).data, "head_sha": head}, status=201)


class SourceDetailView(SourceRouteView):
    def get(self, request: Request, slug: str, source_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        with read_evidence(safety_file, request.user) as repository:
            if not repository.supports_sources:
                raise Http404
            source = next((s for s in repository.sources() if s.id == source_id), None)
            if source is None:
                raise Http404
            return Response(
                {
                    "safety_file": SafetyFileSerializer(safety_file).data,
                    "can_edit": can_edit(safety_file, request.user, repository),
                    "source": SourceSerializer(
                        source, context={"available": originals_available(repository, [source])}
                    ).data,
                    "history": CommitSerializer(
                        repository.history(f"sources/{source_id}/source.yaml"), many=True
                    ).data,
                    # Read at the same version as the record, so the page
                    # never lists a run its source does not yet show.
                    "extractions": [_summary(run) for run in repository.extractions(source_id)],
                    "review": _review(repository.review_status(source_id)),
                    "head_sha": repository.head_sha,
                }
            )


class SourceWithdrawView(SourceRouteView):
    def post(self, request: Request, slug: str, source_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        serializer = SourceWithdrawSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        source, head = withdraw_supplier_source(
            safety_file,
            request.user,
            source_id,
            reason=serializer.validated_data["reason"],
            expected_head=serializer.validated_data["expected_head"],
        )
        return Response({"source": SourceSerializer(source).data, "head_sha": head})


class ReadsTheOriginal(SourceRouteView):
    """A route that reads the supplier's original from the safety file's history."""

    def handle_exception(self, exc):
        # Only on a route that reads the original does a missing or changed
        # file mean the original: elsewhere the generic answer is the honest one.
        if isinstance(exc, OriginalMismatchError | FileNotFoundError):
            return Response(
                {
                    "detail": (
                        "Turva could not find this supplier's original whole in the safety "
                        "file, so it is not shown. Ask an administrator to inspect the file."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return super().handle_exception(exc)


class SourceOriginalView(ReadsTheOriginal):
    """The supplier's document, as an attachment, never shown inline.

    Rescanned for malware before it is given out (ADR 0013).
    """

    def handle_exception(self, exc):
        if isinstance(exc, RefusedDownloadError):
            # 409 for malware found: the request was fine, the document is
            # not. 503 while the scanner cannot answer: try again later.
            code = 409 if exc.reason == "malware-found" else 503
            return Response({"detail": str(exc), "refused_because": exc.reason}, status=code)
        return super().handle_exception(exc)

    def get(self, request: Request, slug: str, source_id: str) -> HttpResponse:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        serializer = OriginalRequestSerializer(data=request.query_params.dict())
        serializer.is_valid(raise_exception=True)
        original = download_original(
            safety_file, request.user, source_id, serializer.validated_data["version"]
        )
        extension = "pdf" if original.source.original.media_type == "application/pdf" else "docx"
        response = HttpResponse(original.data, content_type=original.source.original.media_type)
        # Our own filename, never the supplied one, so a hostile name is never
        # sent back in a header.
        response["Content-Disposition"] = f'attachment; filename="{source_id}.{extension}"'
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, no-store"
        response["Content-Security-Policy"] = "default-src 'none'; sandbox"
        response["X-Turva-Original-SHA256"] = original.source.original.sha256
        return response


class SupplierDocumentView(ReadsTheOriginal):
    """The supplier's whole Word document, as Turva read it, for the reading pages.

    Text in typed pieces, never the supplier's own markup or styles. Each
    picture comes from `SupplierPictureView`, redrawn.
    """

    def get(self, request: Request, slug: str, source_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        serializer = OriginalRequestSerializer(data=request.query_params.dict())
        serializer.is_valid(raise_exception=True)
        walk = read_supplier_document(
            safety_file, request.user, source_id, serializer.validated_data["version"]
        )
        response = Response({"document": walk.to_dict()})
        response["Cache-Control"] = "private, no-store"
        return response


class SupplierPictureView(ReadsTheOriginal):
    """One picture from the supplier's Word document, decoded and drawn again as a PNG."""

    def get(self, request: Request, slug: str, source_id: str, number: int) -> HttpResponse:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        serializer = OriginalRequestSerializer(data=request.query_params.dict())
        serializer.is_valid(raise_exception=True)
        picture = read_supplier_picture(
            safety_file, request.user, source_id, serializer.validated_data["version"], number
        )
        if picture is None:
            return Response(
                {"detail": "Turva does not show this picture."}, status=status.HTTP_404_NOT_FOUND
            )

        response = HttpResponse(picture, content_type="image/png")
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, no-store"
        response["Content-Security-Policy"] = "default-src 'none'; sandbox"
        return response


class DrawsThePages(ReadsTheOriginal):
    """A route that draws the supplier's PDF in the page worker."""

    def handle_exception(self, exc):
        if isinstance(exc, PagePictureError):
            # Only Turva's own message: never the worker's output.
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return super().handle_exception(exc)


class SupplierPagesView(DrawsThePages):
    """Every page's size in the supplier's PDF, as shown, for the reading pages' frame."""

    def get(self, request: Request, slug: str, source_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        serializer = OriginalRequestSerializer(data=request.query_params.dict())
        serializer.is_valid(raise_exception=True)
        pages = read_supplier_pages(
            safety_file, request.user, source_id, serializer.validated_data["version"]
        )
        response = Response({"pages": pages})
        response["Cache-Control"] = "private, no-store"
        return response


class SupplierPageView(DrawsThePages):
    """One page of the supplier's PDF, drawn as a fresh PNG."""

    def get(self, request: Request, slug: str, source_id: str, number: int) -> HttpResponse:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        serializer = OriginalRequestSerializer(data=request.query_params.dict())
        serializer.is_valid(raise_exception=True)
        picture = read_supplier_page(
            safety_file, request.user, source_id, serializer.validated_data["version"], number
        )
        if picture is None:
            return Response(
                {"detail": "The document has no such page."}, status=status.HTTP_404_NOT_FOUND
            )

        response = HttpResponse(picture, content_type="image/png")
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, no-store"
        response["Content-Security-Policy"] = "default-src 'none'; sandbox"
        return response


def _review(status: ReviewStatus) -> dict:
    """Where review stands. Complete is about review, not about what was read."""
    return {
        "extraction": status.extraction,
        "outstanding": status.outstanding,
        "complete": status.complete,
    }


def _decisions(repository: SafetyFileRepository, source_id: str, extraction_id: str) -> dict:
    """A reading's decisions: every entry, oldest first, and each item's standing one."""
    entries = repository.reviews(source_id, extraction_id)
    path = f"sources/{source_id}/reviews/{extraction_id}.yaml"

    return {
        "entries": [entry.to_dict() for entry in entries],
        "standing": {item: entry.to_dict() for item, entry in effective_decisions(entries).items()},
        # Newest first. Each decision is its own commit, so its author is the decider.
        "history": CommitSerializer(repository.history(path, limit=None), many=True).data,
    }


def _hazard_summary(hazard: Hazard | None) -> dict | None:
    if hazard is None:
        return None
    return {"id": hazard.id, "title": hazard.title}


def _summary(run) -> dict:
    """A run as listed: who read it how, and its counts, without its rows."""
    data = run.to_dict()
    return {key: data[key] for key in ("id", "extractor", "column_map", "counts")}


class ExtractionListView(ReadsTheOriginal):
    """A source's extraction runs, and recording a new one."""

    def get(self, request: Request, slug: str, source_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        with read_evidence(safety_file, request.user) as repository:
            if not repository.supports_sources:
                raise Http404
            runs = repository.extractions(source_id)
            return Response(
                {
                    "can_edit": can_edit(safety_file, request.user, repository),
                    "extractions": [_summary(run) for run in runs],
                    "head_sha": repository.head_sha,
                }
            )

    def post(self, request: Request, slug: str, source_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        serializer = ExtractionRecordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        run, head = record_extraction(
            safety_file,
            request.user,
            source_id,
            column_map=serializer.validated_data["column_map"],
            expected_head=serializer.validated_data["expected_head"],
        )
        return Response({"extraction": run.to_dict(), "head_sha": head}, status=201)


class ExtractionPreviewView(ReadsTheOriginal):
    """What Turva would read, with its guessed map or the CSO's. Saves nothing."""

    def post(self, request: Request, slug: str, source_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        serializer = ExtractionPreviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        run, head = preview_extraction(
            safety_file, request.user, source_id, serializer.validated_data.get("column_map")
        )
        return Response({"extraction": run.to_dict(), "head_sha": head})


class ExtractionDetailView(SourceRouteView):
    """One recorded run: every candidate and every unreadable item."""

    def get(self, request: Request, slug: str, source_id: str, extraction_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        if not EXTRACTION_ID.fullmatch(extraction_id):
            raise Http404
        with read_evidence(safety_file, request.user) as repository:
            if not repository.supports_sources:
                raise Http404
            run = next(
                (run for run in repository.extractions(source_id) if run.id == extraction_id), None
            )
            if run is None:
                raise Http404
            return Response(
                {
                    "safety_file": SafetyFileSerializer(safety_file).data,
                    "can_edit": can_edit(safety_file, request.user, repository),
                    "source": SourceSerializer(repository.source(source_id)).data,
                    "extraction": run.to_dict(),
                    "decisions": _decisions(repository, source_id, extraction_id),
                    "review": _review(repository.review_status(source_id)),
                    "head_sha": repository.head_sha,
                }
            )


class DecisionView(SourceRouteView):
    """Record one CSO decision about one item of a reading."""

    def post(self, request: Request, slug: str, source_id: str, extraction_id: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
        _source_id(source_id)
        if not EXTRACTION_ID.fullmatch(extraction_id):
            raise Http404
        serializer = DecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data

        recorded, head = record_supplier_decision(
            safety_file,
            request.user,
            source_id,
            extraction_id,
            item=values["item"],
            decision=values["decision"],
            expected_head=values["expected_head"],
            reason=values.get("reason", ""),
            hazard_id=values.get("hazard"),
            hazards=values.get("hazards"),
            new_hazard=values.get("new_hazard"),
        )
        return Response(
            {
                "decision": recorded.entry.to_dict(),
                "hazard": _hazard_summary(recorded.hazard),
                "head_sha": head,
            },
            status=201,
        )
