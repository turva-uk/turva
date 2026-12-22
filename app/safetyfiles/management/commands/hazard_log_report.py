"""List which safety files' hazard logs their next save would write differently.

Read only: it commits nothing, to any safety file. A log written an older way
is still shown and exported until the file's next ordinary save writes it
again. See `app/safetyfiles/log_report.py`.
"""

from __future__ import annotations

from typing import cast

from django.core.management.base import BaseCommand, CommandParser

from app.safetyfiles.log_report import LogReport, hazard_log_report
from app.safetyfiles.models import SafetyFile


class Command(BaseCommand):
    help = (
        "List each safety file whose committed hazard log its next save would write "
        "differently, and any field no view can show as typed. Writes nothing."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "slugs", nargs="*", help="The safety files to report on. Every one, when none is named."
        )

    def handle(self, *args: object, **options: object) -> None:
        slugs = cast(list[str], options["slugs"])
        files = SafetyFile.objects.order_by("slug")
        if slugs:
            files = files.filter(slug__in=slugs)

        for safety_file in files:
            report = hazard_log_report(safety_file.repository())
            self.stdout.write(f"{safety_file.slug}: {_described(report)}")

        self.stdout.write("Nothing was written.")


def _described(report: LogReport) -> str:
    """One report in a sentence."""
    if report.state == "unreadable":
        return "Turva cannot read its hazard log or hazards."
    if report.state == "out-of-date":
        said = "its hazard log does not match its hazards, so it is not shown or exported."
    elif report.state == "current":
        said = "its hazard log is written as a save writes it now."
    elif report.changed:
        said = (
            f"its hazard log was written before typed text was escaped ({report.writing}). "
            f"Its next save changes {', '.join(report.changed)}."
        )
    else:
        said = (
            f"its hazard log was written before typed text was escaped ({report.writing}). "
            "Its next save changes no hazard's detail."
        )

    if report.unfaithful is not None:
        said += f" Turva cannot show {report.unfaithful} as typed: change it and save it."

    return said
