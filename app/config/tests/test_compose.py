"""The dev stack can run once per worktree.

Two git worktrees each run `./s/up` while a stacked change is being built in
one of them. Docker allows one container per name on a machine, and one
process per published port, so a fixed `container_name` or a fixed host port
stops the second stack from starting. Its Django suite then cannot run at all.

These tests read `docker-compose.yml` and hold it to the rules that keep a
second stack possible, and to the one that lets a throwaway stack keep its
safety files apart.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pytest
import yaml
from django.conf import settings

COMPOSE_FILE = Path(settings.BASE_DIR) / "docker-compose.yml"

#: `${TURVA_SOMETHING_PORT:-1234}:5678`, optionally with a protocol suffix.
PORT_FROM_ENVIRONMENT = re.compile(
    r"^\$\{TURVA_[A-Z]+_PORT:-\d+\}:\d+(/(tcp|udp))?$",
)


def load_services() -> dict[str, dict[str, Any]]:
    """The `services` mapping from the compose file."""
    data = yaml.safe_load(COMPOSE_FILE.read_text())
    services = data["services"]
    assert isinstance(services, dict)

    return services


def published_ports() -> list[tuple[str, str]]:
    """Each `(service, port mapping)` the compose file publishes."""
    found: list[tuple[str, str]] = []

    for name, service in load_services().items():
        for port in service.get("ports", []):
            found.append((name, str(port)))

    return found


def test_no_service_fixes_its_container_name() -> None:
    fixed = [name for name, service in load_services().items() if "container_name" in service]

    assert fixed == []


@pytest.mark.parametrize(("service", "port"), published_ports())
def test_every_published_port_reads_the_environment(service: str, port: str) -> None:
    assert PORT_FROM_ENVIRONMENT.match(port), f"{service} publishes {port!r}"


def test_each_port_has_its_own_variable() -> None:
    variables = [re.findall(r"TURVA_[A-Z]+_PORT", port) for _, port in published_ports()]
    names = [found[0] for found in variables if found]

    assert len(names) == len(set(names))


def test_the_default_ports_are_unchanged() -> None:
    """The main checkout keeps the addresses everyone already uses."""
    defaults = {
        re.sub(r"^\$\{(TURVA_[A-Z]+_PORT):-(\d+)\}.*$", r"\1", port): re.sub(
            r"^\$\{TURVA_[A-Z]+_PORT:-(\d+)\}.*$", r"\1", port
        )
        for _, port in published_ports()
    }

    assert defaults == {
        "TURVA_WEB_PORT": "8000",
        "TURVA_FRONTEND_PORT": "5173",
        "TURVA_HTTP_PORT": "80",
        "TURVA_HTTPS_PORT": "443",
        "TURVA_POSTGRES_PORT": "5433",
    }


#: Where the container keeps the safety file repositories, the system of record.
SAFETY_FILES_IN_CONTAINER = "/srv/.turva-data/safety-files"

#: `${TURVA_DATA_DIR:-<default>}/safety-files`, the host side of that mount.
SAFETY_FILES_ON_HOST = re.compile(r"^\$\{TURVA_DATA_DIR:-(?P<default>[^}]+)\}/safety-files$")


def safety_files_mount() -> str:
    """The host side of the web service's safety file bind mount."""
    found: list[str] = []

    for volume in load_services()["web"].get("volumes", []):
        host, _, container = str(volume).rpartition(":")
        if container == SAFETY_FILES_IN_CONTAINER:
            found.append(host)

    assert len(found) == 1, f"expected one mount at {SAFETY_FILES_IN_CONTAINER}, found {found}"

    return found[0]


def test_the_safety_files_folder_reads_the_environment() -> None:
    """The screenshot run gives its throwaway stack a folder of its own."""
    assert SAFETY_FILES_ON_HOST.match(safety_files_mount())


def test_the_safety_files_folder_defaults_to_the_one_used_before() -> None:
    """Without TURVA_DATA_DIR, every stack keeps the repositories where they were."""
    match = SAFETY_FILES_ON_HOST.match(safety_files_mount())

    assert match is not None
    assert match["default"] == "./.turva-data"


class TestScanner:
    """TH-012: the `clamav` service runs as the Helm chart runs it, and only when asked.

    ADR 0013. The `scanner` profile is how a developer proves the chart's
    settings work, so it must use the same ones.
    """

    def clamav(self) -> dict[str, Any]:
        return load_services()["clamav"]

    def test_it_is_off_unless_the_scanner_profile_is_chosen(self) -> None:
        assert self.clamav()["profiles"] == ["scanner"]

    def test_it_runs_unprivileged_as_turva_s_uid_on_a_read_only_root(self) -> None:
        clamav = self.clamav()

        assert clamav["entrypoint"] == ["/init-unprivileged"]
        assert clamav["user"] == "1000:1000"
        assert clamav["read_only"] is True
        assert clamav["cap_drop"] == ["ALL"]
        assert "no-new-privileges:true" in clamav["security_opt"]

    def test_only_the_socket_logs_and_signatures_are_writable(self) -> None:
        clamav = self.clamav()

        conf = (Path(settings.BASE_DIR) / "helm/turva/files/clamd.conf").read_text()
        [socket] = re.findall(r"^LocalSocket (\S+)$", conf, flags=re.MULTILINE)
        socket_folder = str(Path(socket).parent)

        writable = [entry.split(":")[0] for entry in clamav["tmpfs"]]
        assert writable == [socket_folder, "/var/log/clamav"]
        assert "${TURVA_CLAMAV_SIGNATURES:-clamav_signatures}:/var/lib/clamav" in clamav["volumes"]
        assert "clamav_signatures" in yaml.safe_load(COMPOSE_FILE.read_text())["volumes"]

    def test_it_reads_the_settings_the_helm_chart_reads(self) -> None:
        assert "./helm/turva/files/clamd.conf:/etc/clamav/clamd.conf:ro" in self.clamav()["volumes"]

    def test_its_image_is_pinned_to_a_release(self) -> None:
        assert re.fullmatch(r"clamav/clamav-debian:\d+\.\d+\.\d+", self.clamav()["image"])

    def test_it_reports_healthy_only_once_clamd_answers(self) -> None:
        healthcheck = self.clamav()["healthcheck"]

        assert healthcheck["test"] == ["CMD", "clamdcheck.sh"]
        assert healthcheck["start_period"] == "300s"


class TestScannerWatch:
    """TH-012: the alert job runs with the scanner, every 15 minutes, away from the evidence."""

    def watch(self) -> dict[str, Any]:
        return load_services()["scanner-watch"]

    def test_it_runs_only_with_the_scanner(self) -> None:
        watch = self.watch()

        assert watch["profiles"] == ["scanner"]
        assert watch["depends_on"]["clamav"]["condition"] == "service_healthy"

    def test_it_checks_the_scanner_every_fifteen_minutes(self) -> None:
        watch = self.watch()
        command = " ".join(watch["command"])

        assert watch["environment"]["CLAMD_HOST"] == "clamav"
        assert "python manage.py check_scanner" in command
        assert "sleep 900" in command

    def test_it_is_given_no_safety_file(self) -> None:
        mounts = [str(volume).split(":")[1] for volume in self.watch()["volumes"]]

        assert SAFETY_FILES_IN_CONTAINER not in mounts


class TestReminders:
    """TH-005: the workshop reminder job runs only when asked, every hour (ADR 0019)."""

    def reminders(self) -> dict[str, Any]:
        return load_services()["reminders"]

    def test_it_is_off_unless_the_reminders_profile_is_chosen(self) -> None:
        assert self.reminders()["profiles"] == ["reminders"]

    def test_it_sends_due_reminders_every_hour(self) -> None:
        command = " ".join(self.reminders()["command"])

        assert "python manage.py send_reminders" in command
        assert "sleep 3600" in command

    def test_it_reads_the_same_safety_files_as_web(self) -> None:
        """Mounted as `web` mounts them, and writable, since a read takes the shared lock."""
        mounts = [str(volume) for volume in self.reminders()["volumes"]]

        assert f"{safety_files_mount()}:{SAFETY_FILES_IN_CONTAINER}" in mounts
