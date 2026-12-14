"""Serializers for the JSON API.

**These convert between JSON and the domain. They do not implement the domain.**

That distinction is the whole reason the API is safe to have, and it is stated
at length in [ADR 0003](../../specifications/adr/0003-react-frontend-over-drf.md).
Concretely: a `ModelSerializer` over `SafetyFile` with a default `create()`
would write an index row without writing the repository, producing a safety
file that exists in the database and nowhere on disk. That is the exact
inversion of "Git is the system of record", and it would look like working
code.

So the write serializers here deliberately do *not* inherit from
`ModelSerializer`. They validate input and hand it to the service functions,
which own the ordering, the failure behaviour and the identifier rules.
"""

from __future__ import annotations

from typing import Any

from django.contrib.auth import authenticate
from rest_framework import serializers

from app.accounts.forms import ProfileForm, RegistrationForm
from app.accounts.models import Regulator, User
from app.safetyfiles.models import STANDARD_CHOICES, SafetyFile
from safety_file.errors import SafetyFileError
from safety_file.models import CONTROL_TYPES, HAZARD_STATUSES, MITIGATION_STATUSES
from safety_file.risk import risk_level_label

# --------------------------------------------------------------------- users


class UserSerializer(serializers.ModelSerializer):
    """The signed-in user, as the interface needs to render them.

    Read-only. Changing a profile goes through `ProfileUpdateSerializer`, which
    has rules this one would silently skip.
    """

    full_name = serializers.CharField(source="get_full_name", read_only=True)
    professional_registration = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "first_name",
            "last_name",
            "full_name",
            "organisation",
            "job_role",
            "professional_regulator",
            "registration_number",
            "professional_registration",
            "registration_verified",
            "is_cso",
            "cso_declared_at",
            "is_verified",
            "is_staff",
        )
        read_only_fields = fields


class ProfileUpdateSerializer(serializers.Serializer):
    """Edit your own profile.

    Adapts `ProfileForm` rather than maintaining a second implementation of
    the declaration rules. A PATCH is merged with stored fields before that
    full-form validation; omitted fields must not withdraw a declaration.

    Email is absent deliberately: it is the account identifier that ties
    historic commits to a person, so changing it needs a re-confirmation flow
    rather than a writable field.

    `registration_verified` is absent for a stronger reason - it records that a
    human checked a registration against a regulator's public register, and a
    user must never be able to assert that about themselves. It is settable
    only through the admin. See TH-009 in SAFETY.md.
    """

    first_name = serializers.CharField(max_length=50)
    last_name = serializers.CharField(max_length=50)
    organisation = serializers.CharField(max_length=100, allow_blank=True, required=False)
    job_role = serializers.CharField(max_length=100, allow_blank=True, required=False)
    professional_regulator = serializers.ChoiceField(
        choices=Regulator.choices, allow_blank=True, required=False
    )
    registration_number = serializers.CharField(max_length=40, allow_blank=True, required=False)
    is_cso = serializers.BooleanField(required=False)
    confirm_cso_criteria = serializers.BooleanField(required=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        data = {field: getattr(self.instance, field) for field in ProfileForm.Meta.fields}
        data["confirm_cso_criteria"] = self.instance.is_cso
        data.update(attrs)
        self.profile_form = ProfileForm(data=data, instance=self.instance)
        if not self.profile_form.is_valid():
            raise serializers.ValidationError(dict(self.profile_form.errors))
        return attrs

    def update(self, instance: User, validated_data: dict[str, Any]) -> User:
        return self.profile_form.save()


# -------------------------------------------------------------- authentication


class LoginSerializer(serializers.Serializer):
    """Credentials for a session login."""

    email = serializers.EmailField()
    password = serializers.CharField(
        write_only=True, trim_whitespace=False, style={"input_type": "password"}
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        user = authenticate(
            request=self.context.get("request"),
            username=attrs["email"],
            password=attrs["password"],
        )
        if user is None:
            # One message for both "no such account" and "wrong password".
            # Distinguishing them tells an attacker which addresses are
            # registered.
            raise serializers.ValidationError(
                {"detail": "Email address or password is incorrect."}, code="authorization"
            )
        attrs["user"] = user
        return attrs


class RegistrationSerializer(serializers.Serializer):
    """Create an account.

    Adapts `RegistrationForm`, including password checks against the proposed
    name and email. Validating the password alone skips those checks.
    """

    email = serializers.EmailField()
    first_name = serializers.CharField(max_length=50)
    last_name = serializers.CharField(max_length=50)
    organisation = serializers.CharField(max_length=100, allow_blank=True, required=False)
    job_role = serializers.CharField(max_length=100, allow_blank=True, required=False)
    password = serializers.CharField(
        write_only=True, trim_whitespace=False, style={"input_type": "password"}
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        self.registration_form = RegistrationForm(
            data={**attrs, "password1": attrs["password"], "password2": attrs["password"]}
        )
        if not self.registration_form.is_valid():
            raise serializers.ValidationError(
                {
                    "password" if key.startswith("password") else key: list(messages)
                    for key, messages in self.registration_form.errors.items()
                }
            )
        return attrs

    def create(self, validated_data: dict[str, Any]) -> User:
        return self.registration_form.save()


class VerificationSerializer(serializers.Serializer):
    user_id = serializers.UUIDField()
    token = serializers.CharField(max_length=200, trim_whitespace=False)


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=200)
    token = serializers.CharField(max_length=200, trim_whitespace=False)
    new_password1 = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password2 = serializers.CharField(write_only=True, trim_whitespace=False)


# -------------------------------------------------------------- safety files


class SafetyFileSerializer(serializers.ModelSerializer):
    """A safety file as the index knows it.

    `ModelSerializer` is safe *here* because this one is read-only. The write
    path is `SafetyFileCreateSerializer`, which is not a ModelSerializer for
    the reason given at the top of this module.
    """

    owner_name = serializers.CharField(source="owner.get_full_name", read_only=True)
    standard_display = serializers.CharField(source="get_standard_display", read_only=True)
    url = serializers.CharField(source="get_absolute_url", read_only=True)
    exists_on_disk = serializers.BooleanField(read_only=True)
    under_nda = serializers.SerializerMethodField()

    class Meta:
        model = SafetyFile
        fields = (
            "id",
            "slug",
            "name",
            "standard",
            "standard_display",
            "organisation",
            "owner_name",
            "visibility",
            "under_nda",
            "url",
            "exists_on_disk",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_under_nda(self, safety_file: SafetyFile) -> bool | None:
        """Whether the file is under an NDA, read from Git as access is (ADR 0011).

        Read without the repository lock, since a response may be built while
        a write holds it. None when the repository cannot be read.
        """
        try:
            return safety_file.repository().under_nda
        except SafetyFileError, OSError:
            return None


class SafetyFileCreateSerializer(serializers.Serializer):
    """The four questions asked when creating a safety file.

    Deliberately not a `ModelSerializer`. Creating a safety file writes a Git
    repository first and an index row second, and leaves the repository intact
    if the index write fails. A generated `create()` would do neither.

    The view calls `create_safety_file()` with these values; this class does
    not save anything itself.
    """

    name = serializers.CharField(max_length=200)
    standard = serializers.ChoiceField(choices=STANDARD_CHOICES, default="DCB0160")
    organisation = serializers.CharField(max_length=200)
    intended_use = serializers.CharField()

    def validate_name(self, value: str) -> str:
        name = value.strip()
        if not name:
            raise serializers.ValidationError("Give the system a name.")
        return name


# ------------------------------------------------- hazards, mitigations, history
#
# Read models from the repository rather than the database. They are plain
# serializers over the storage layer's dataclasses, not ModelSerializers, because
# there is no model: the hazard lives in a file.


class StrictWriteSerializer(serializers.Serializer):
    """Unknown write fields are errors, not silently discarded safety content."""

    def to_internal_value(self, data):
        if isinstance(data, dict) and (unknown := set(data) - set(self.fields)):
            raise serializers.ValidationError(
                {field: ["This field cannot be set."] for field in sorted(unknown)}
            )
        return super().to_internal_value(data)


class StrictScore(serializers.IntegerField):
    def to_internal_value(self, data):
        if type(data) is not int:
            raise serializers.ValidationError("Select an integer score from 1 to 5.")
        return super().to_internal_value(data)


class EvidenceText(serializers.CharField):
    """Keep recorded wording/formatting on an unchanged full-form edit.

    A folded YAML paragraph often ends in a newline. DRF's default stripping
    would otherwise create a version even when no input was changed.
    """

    def __init__(self, **kwargs):
        super().__init__(trim_whitespace=False, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if not self.allow_blank and not value.strip():
            self.fail("blank")
        return value


class AssessmentWriteSerializer(StrictWriteSerializer):
    severity = StrictScore(min_value=1, max_value=5)
    likelihood = StrictScore(min_value=1, max_value=5)

    def validate(self, attrs):
        if set(attrs) != {"severity", "likelihood"}:
            raise serializers.ValidationError(
                "Supply both severity and likelihood for this assessment."
            )
        return attrs


def refuse_closing_unassessed(attrs: dict) -> None:
    """Layout rule 14: only an open hazard may wait for its residual assessment."""
    status = attrs.get("status", "open")
    if status in ("closed", "transferred") and "residual" in attrs and attrs["residual"] is None:
        # On both score boxes, where the form shows it.
        message = f"Assess the risk left after this hazard's mitigations before it is {status}."
        raise serializers.ValidationError(
            {"residual": {"severity": [message], "likelihood": [message]}}
        )


class HazardWriteSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")
    title = EvidenceText(max_length=200)
    status = serializers.ChoiceField(choices=HAZARD_STATUSES, default="open")
    owner = serializers.EmailField()
    cause = EvidenceText()
    effect = EvidenceText()
    harm = EvidenceText()
    justification = EvidenceText(allow_blank=True, required=False)
    body = serializers.CharField(allow_blank=True, required=False, trim_whitespace=False)
    initial = AssessmentWriteSerializer()
    # Null while the risk left after the mitigations has not been assessed:
    # sent explicitly, so a client never leaves it out by accident.
    residual = AssessmentWriteSerializer(allow_null=True)

    def validate(self, attrs):
        # DRF skips required fields under partial=True. The precondition is
        # mandatory even for a PATCH that changes just one field.
        if "expected_head" not in attrs:
            raise serializers.ValidationError(
                {"expected_head": "The version you opened is required."}
            )
        refuse_closing_unassessed(attrs)
        return attrs


class PDFRequestSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")


class MitigationWriteSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")
    title = EvidenceText(max_length=200)
    status = serializers.ChoiceField(choices=MITIGATION_STATUSES, default="proposed")
    owner = serializers.EmailField()
    control_type = serializers.ChoiceField(choices=CONTROL_TYPES)
    hazards = serializers.ListField(
        child=serializers.RegexField(r"^HAZ-[0-9]{3}$"), max_length=999, default=list
    )
    evidence = EvidenceText(allow_blank=True, required=False)
    body = serializers.CharField(allow_blank=True, required=False, trim_whitespace=False)

    def validate(self, attrs):
        if "expected_head" not in attrs:
            raise serializers.ValidationError(
                {"expected_head": "The version you opened is required."}
            )
        if "hazards" in attrs and len(attrs["hazards"]) != len(set(attrs["hazards"])):
            raise serializers.ValidationError({"hazards": "Select each hazard only once."})
        return attrs


class AssessmentSerializer(serializers.Serializer):
    severity = serializers.IntegerField(read_only=True)
    likelihood = serializers.IntegerField(read_only=True)
    # Derived from severity and likelihood by the storage layer. Read-only here
    # and everywhere: no code path may let a client set a risk level.
    risk_level = serializers.IntegerField(read_only=True)
    risk_label = serializers.SerializerMethodField()

    def get_risk_label(self, assessment) -> str:
        return risk_level_label(assessment.risk_level)


class SupplierReferenceSerializer(serializers.Serializer):
    ref = serializers.CharField(read_only=True)
    supplier_id = serializers.CharField(read_only=True)


class HazardSerializer(serializers.Serializer):
    id = serializers.CharField(read_only=True)
    title = serializers.CharField(read_only=True)
    status = serializers.CharField(read_only=True)
    owner = serializers.CharField(read_only=True)
    created = serializers.DateField(read_only=True)
    updated = serializers.DateField(read_only=True)
    initial = AssessmentSerializer(read_only=True)
    #: Null until the CSO has assessed the risk left after the mitigations.
    residual = AssessmentSerializer(read_only=True, allow_null=True)
    cause = serializers.CharField(read_only=True)
    effect = serializers.CharField(read_only=True)
    harm = serializers.CharField(read_only=True)
    justification = serializers.CharField(read_only=True)
    mitigations = serializers.ListField(child=serializers.CharField(), read_only=True)
    requires_elimination = serializers.BooleanField(read_only=True)
    #: The supplier items this hazard came from, such as SRC-001/EXT-001/C-001.
    source = SupplierReferenceSerializer(many=True, read_only=True)
    body = serializers.CharField(read_only=True)


class MitigationSerializer(serializers.Serializer):
    id = serializers.CharField(read_only=True)
    title = serializers.CharField(read_only=True)
    status = serializers.CharField(read_only=True)
    owner = serializers.CharField(read_only=True)
    created = serializers.DateField(read_only=True)
    updated = serializers.DateField(read_only=True)
    control_type = serializers.CharField(read_only=True)
    evidence = serializers.CharField(read_only=True)
    hazards = serializers.ListField(child=serializers.CharField(), read_only=True)
    body = serializers.CharField(read_only=True)


class CommitSerializer(serializers.Serializer):
    """One entry in the audit trail.

    This is the record a regulator or a court would examine, so the author is
    not optional and is never a service account.
    """

    short_sha = serializers.CharField(read_only=True)
    subject = serializers.CharField(read_only=True)
    author_name = serializers.CharField(read_only=True)
    author_email = serializers.EmailField(read_only=True)
    committed_at = serializers.DateTimeField(read_only=True)
