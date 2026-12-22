"""Checks that every pre-commit hook is given every file it should check.

Usage: s/floors/reach [--hook-files FILE]

A hook whose `files`, `exclude` or `types` stop matching a folder still
passes, having checked nothing there, and can go on passing that way for
months. So each rule below names, from the tracked
files themselves, what a hook must receive, and this fails when a file is
missing. A rule that matches no file at all fails too, because a rule
pointed at a renamed folder would otherwise pass forever.

What each hook receives is asked of pre-commit itself, through its own
matching code, `pre_commit.commands.run.Classifier`. That is not a published
interface, so a pre-commit upgrade can change it. This then fails loudly
rather than passing. `--hook-files` reads the answer from a JSON file of
hook id to file list instead, which is how the bats tests run it.

Safe to run twice: it changes nothing.
"""

from __future__ import annotations

import json
import os
import re
import shlex
import subprocess
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAX_INVENTORY_BYTES = 4 * 1024 * 1024

SHELL_SHEBANG = re.compile(rb"^#!.*\b(ba|da)?sh\b|^#!.*\bbats\b")
PYTHON_SHEBANG = re.compile(rb"^#![^\n]*\bpython(?:[0-9]+(?:\.[0-9]+)*)?\b")
# Git counts a file with a NUL byte in its first 8000 as binary.
BINARY_SNIFF_BYTES = 8000

PYTHON_TEST = re.compile(r"(^|/)(tests/|conftest\.py$|test_[^/]+\.py$|[^/]+_test\.py$)")


@dataclass(frozen=True)
class Rule:
    """The files one hook must receive, picked from the tracked files."""

    hook_id: str
    covers: str
    wanted: Callable[[str], bool]


def is_text(path: str) -> bool:
    """Whether pre-commit counts `path` as text, and so gives it to a text hook.

    Asked of `identify`, the library pre-commit itself uses, so the two never
    disagree. It goes by a file's extension first: a small PDF with no NUL
    byte is still binary to it, as it is to every hook. Only the bats tests
    run this without pre-commit's Python, and there it falls back to Git's
    own test, a NUL byte in the first 8000.
    """
    try:
        from identify.identify import tags_from_path
    except ImportError:
        with open(path, "rb") as file:
            return b"\0" not in file.read(BINARY_SNIFF_BYTES)

    return "text" in tags_from_path(path)


def has_shell_shebang(path: str) -> bool:
    with open(path, "rb") as file:
        return bool(SHELL_SHEBANG.match(file.readline(512)))


def matches(pattern: str, unless: str | None = None) -> Callable[[str], bool]:
    """A file whose path matches `pattern`, and not `unless` when given."""

    def wanted(path: str) -> bool:
        if unless is not None and re.search(unless, path):
            return False

        return re.search(pattern, path) is not None

    return wanted


def text_file(unless: str | None = None) -> Callable[[str], bool]:
    def wanted(path: str) -> bool:
        if unless is not None and re.search(unless, path):
            return False

        return is_text(path)

    return wanted


def shell_script(path: str) -> bool:
    return path.endswith((".sh", ".bash", ".bats")) or has_shell_shebang(path)


def python_source(path: str) -> bool:
    """Independent source inventory, including extensionless Python commands."""
    if path.startswith("specifications/archive/"):
        return False
    if path.endswith((".py", ".pyw")):
        return True
    with open(path, "rb") as file:
        return bool(PYTHON_SHEBANG.match(file.readline(512)))


def bandit_source(path: str) -> bool:
    return python_source(path) and not PYTHON_TEST.search(path)


def bandit_test(path: str) -> bool:
    return python_source(path) and bool(PYTHON_TEST.search(path))


# Each exception below matches an `exclude:` in .pre-commit-config.yaml and
# says why, so a new one has to be argued for here as well as there.
#
# The editor corpus holds Markdown samples beside the reading recorded for
# each, and both are compared byte for byte. A sample's trailing spaces are
# a line break, and its last line is part of the case, so no hook may tidy
# one. cspell still reads them.
EDITOR_CORPUS = r"^frontend/src/components/markdown-editor/fixtures/"
UNTIDIED = rf"\.(svg|cjs)$|{EDITOR_CORPUS}"

# Screenshots large enough to need a higher limit than every other file.
SCREENSHOTS = r"^(frontend/public/(user-stories|guides)|plans/screenshots)/.*\.png$"

RULES = [
    Rule(
        "trailing-whitespace",
        "every text file but SVG, .cjs and the editor corpus",
        text_file(UNTIDIED),
    ),
    Rule(
        "end-of-file-fixer",
        "every text file but SVG, .cjs and the editor corpus",
        text_file(UNTIDIED),
    ),
    Rule("check-merge-conflict", "every text file", text_file()),
    # The user story and plan screenshots have a larger limit of their own.
    Rule(
        "check-added-large-files",
        "every file but the user story and plan screenshots",
        matches(r".", SCREENSHOTS),
    ),
    Rule(
        "check-screenshot-size",
        "every user story and plan screenshot",
        matches(SCREENSHOTS),
    ),
    # These are trigger candidates only: the native staged scanner receives
    # no filenames. Its execution coverage is separate canary/scan evidence.
    Rule("gitleaks", "every file as a staged-scan trigger", lambda path: True),
    Rule("check-dev-details", "every text file", text_file()),
    # Helm templates are not YAML until rendered. The native Helm chart job
    # checks all deployment phases through s/checks/helm-chart instead.
    Rule(
        "check-yaml",
        "every YAML file except Helm templates",
        matches(r"\.ya?ml$", r"^helm/[^/]+/templates/"),
    ),
    # tsconfig files are JSON with comments, which check-json refuses.
    Rule(
        "check-json",
        "every JSON file but tsconfig",
        matches(r"\.json$", r"^frontend/tsconfig.*\.json$"),
    ),
    Rule("check-toml", "every TOML file", matches(r"\.toml$")),
    Rule("terraform-fmt", "every Terraform source file", matches(r"\.tf$")),
    Rule(
        "zizmor",
        "every workflow and dependabot.yml",
        matches(r"^\.github/(workflows/.*\.ya?ml|dependabot\.ya?ml)$"),
    ),
    Rule(
        "mypy",
        "every Python file in safety_file/, demo/, s/ and manage.py",
        matches(r"^(safety_file|demo|s)/.*\.pyi?$|^manage\.py$"),
    ),
    # Only pytest fixtures/tests get the B101 assertion exemption.
    Rule(
        "bandit-source",
        "every non-test Python source outside specifications/archive/",
        bandit_source,
    ),
    Rule("bandit-tests", "every Python test outside specifications/archive/", bandit_test),
    Rule("ruff-check", "every Python file", matches(r"\.pyi?$")),
    Rule("ruff-format", "every Python file", matches(r"\.pyi?$")),
    Rule("shellcheck", "every shell script and bats test", shell_script),
    Rule("actionlint", "every workflow", matches(r"^\.github/workflows/.*\.ya?ml$")),
    Rule("cspell", "every Markdown file", matches(r"\.(md|markdown)$")),
    Rule(
        "markdownlint",
        "every Markdown file but the editor corpus",
        matches(r"\.(md|markdown)$", EDITOR_CORPUS),
    ),
    Rule(
        "prettier",
        "every Markdown, JSON, YAML and CSS file except Helm templates",
        matches(r"\.(md|markdown|json|ya?ml|css)$", r"^helm/[^/]+/templates/"),
    ),
]


def tracked_files() -> list[str]:
    environment = os.environ.copy()
    for key in ("GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE"):
        environment.pop(key, None)
    # Fixed Git inventory command, no shell; checkout ownership/PATH are trusted.
    listing = subprocess.run(  # nosec B603, B607
        ["git", "ls-files", "-z"], cwd=ROOT, env=environment, capture_output=True, check=True
    )
    if not listing.stdout or not listing.stdout.endswith(b"\0"):
        raise ValueError("tracked-file inventory is empty or incomplete")
    files = [os.fsdecode(path) for path in listing.stdout.split(b"\0") if path]
    if len(set(files)) != len(files):
        raise ValueError("duplicate tracked-file identity")
    for path in files:
        if not Path(path).resolve().is_relative_to(ROOT) or not Path(path).is_file():
            raise ValueError("a tracked file is missing or outside this checkout")
    return files


def files_from_pre_commit(
    files: list[str],
) -> tuple[dict[str, set[str]], dict[str, object]]:
    """Ask pre-commit which of `files` each hook would receive."""
    from pre_commit.clientlib import load_config
    from pre_commit.commands.run import Classifier
    from pre_commit.repository import all_hooks
    from pre_commit.store import Store

    config = load_config(".pre-commit-config.yaml")
    classifier = Classifier.from_config(files, config["files"], config["exclude"])
    received: dict[str, set[str]] = {}
    metadata: dict[str, object] = {}

    for hook in all_hooks(config, Store()):
        identity = hook.alias or hook.id
        if identity in received:
            raise ValueError("duplicate configured hook identity")
        received[identity] = set(classifier.filenames_for_hook(hook))
        metadata[identity] = {
            "entry": hook.entry,
            "args": list(hook.args),
            "pass_filenames": hook.pass_filenames,
        }

    return received, metadata


def unique_keys(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate inventory key")
        result[key] = value
    return result


def bounded_content(path: str | Path) -> bytes:
    with open(path, "rb") as file:
        content = file.read(MAX_INVENTORY_BYTES + 1)
    if len(content) > MAX_INVENTORY_BYTES:
        raise ValueError("inventory exceeds its bound")
    return content


def files_from_json(path: str) -> tuple[dict[str, set[str]], dict[str, object]]:
    content = bounded_content(path)
    listing = json.loads(content, object_pairs_hook=unique_keys)
    if not isinstance(listing, dict):
        raise ValueError("inventory must be a mapping")
    metadata = listing.pop("_metadata", {})
    if not isinstance(metadata, dict):
        raise ValueError("invalid hook metadata")
    for hook_id, paths in listing.items():
        if (
            not isinstance(hook_id, str)
            or not isinstance(paths, list)
            or any(not isinstance(path, str) for path in paths)
            or len(set(paths)) != len(paths)
        ):
            raise ValueError("inventory needs unique string file lists")
    return {hook_id: set(paths) for hook_id, paths in listing.items()}, metadata


def special_policies(
    received: dict[str, set[str]], metadata: dict[str, object], files: list[str]
) -> list[str]:
    found = [
        f"{hook_id}: no explicit reach policy"
        for hook_id in sorted(set(received) - {rule.hook_id for rule in RULES})
    ]
    native = metadata.get("gitleaks")
    expected = ["gitleaks", "git", "--pre-commit", "--redact", "--staged", "--verbose"]
    if (
        not isinstance(native, dict)
        or native.get("pass_filenames") is not False
        or not isinstance(native.get("entry"), str)
        or shlex.split(native["entry"]) != expected
        or native.get("args") != []
    ):
        found.append("gitleaks: native filename-free staged-scan policy is missing or changed")
    for identity, wanted, arguments in (
        ("bandit-source", bandit_source, []),
        ("bandit-tests", bandit_test, ["--tests"]),
    ):
        policy = metadata.get(identity)
        if (
            not isinstance(policy, dict)
            or policy.get("pass_filenames") is not True
            or policy.get("entry") != "python s/utils/bandit-check.py"
            or policy.get("args") != arguments
        ):
            found.append(f"{identity}: fixed scanner policy is missing or changed")
        allowed = {path for path in files if wanted(path)}
        if received.get(identity, set()) - allowed:
            found.append(f"{identity}: receives a file outside its policy")
    return found


def frontend_policies() -> list[str]:
    # The frontend is a separate npm/CI surface, not root-hook TypeScript
    # coverage. Actual referenced-project behaviour has Node tooling regressions.
    import yaml

    package = json.loads(
        bounded_content(ROOT / "frontend/package.json"), object_pairs_hook=unique_keys
    )
    scripts = package["scripts"]
    expected = {
        "typecheck": "tsc -b",
        "lint": "eslint .",
        "test:tooling": "node --test tests/*.test.mjs",
        "test:ci": "npm run test:tooling && vitest run --project=unit",
        "build": "tsc -b && vite build",
        "build-storybook": "storybook build --quiet",
    }
    found = [
        f"frontend: {key} differs from the reviewed separate-surface command"
        for key, value in expected.items()
        if scripts.get(key) != value
    ]
    formatting = scripts.get("format", "")
    if not all(
        value in formatting
        for value in ("prettier --check", "src/**/*.{ts,tsx,css}", "tests/**/*.mjs")
    ):
        found.append("frontend: source and tooling formatting coverage is missing")
    try:
        workflow = yaml.safe_load(bounded_content(ROOT / ".github/workflows/ci.yml"))
    except yaml.YAMLError as error:
        raise ValueError("workflow configuration could not be read") from error
    job = workflow["jobs"]["frontend"]
    commands = {step.get("run", "").strip() for step in job["steps"]}
    for script in ("typecheck", "lint", "format", "test:ci", "build", "build-storybook"):
        if f"npm run {script}" not in commands:
            found.append(f"frontend: CI no longer calls {script}")
    if job["defaults"]["run"]["working-directory"] != "frontend":
        found.append("frontend: CI working directory changed")
    if not list((ROOT / "frontend/tests").glob("*.test.mjs")):
        found.append(
            "frontend: referenced-project and staged-draft tooling regressions are missing"
        )
    return found


def problems(rules: list[Rule], files: list[str], received: dict[str, set[str]]) -> list[str]:
    found: list[str] = []

    for rule in rules:
        wanted = {path for path in files if rule.wanted(path)}

        if not wanted:
            found.append(
                f"{rule.hook_id}: no tracked file is {rule.covers}, so the rule itself points at nothing"
            )
            continue

        if rule.hook_id not in received:
            found.append(f"{rule.hook_id}: no such hook in .pre-commit-config.yaml")
            continue

        for path in sorted(wanted - received[rule.hook_id]):
            found.append(
                f"{rule.hook_id}: is not given {path}, although it should check {rule.covers}"
            )

    return found


def main(arguments: list[str]) -> int:
    os.chdir(ROOT)
    files = tracked_files()

    if arguments[:1] == ["--hook-files"] and len(arguments) == 2:
        received, metadata = files_from_json(arguments[1])
    elif not arguments:
        received, metadata = files_from_pre_commit(files)
    else:
        print("Usage: s/floors/reach [--hook-files FILE]", file=sys.stderr)
        return 1

    found = (
        problems(RULES, files, received)
        + special_policies(received, metadata, files)
        + frontend_policies()
    )
    if any(not paths <= set(files) for paths in received.values()):
        found.append("Hook inventory includes paths outside the tracked scope")

    for problem in found:
        print(problem, file=sys.stderr)

    if found:
        print("A hook that is not given a file passes without checking it.", file=sys.stderr)
        return 1

    print(
        f"Every hook is given what it should check: {len(RULES)} policies over {len(files)} tracked files; native staged-scan triggers and separate frontend commands checked. This is routing/configuration evidence, not proof of scanner execution."
    )

    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (
        OSError,
        ValueError,
        TypeError,
        KeyError,
        AttributeError,
        RuntimeError,
        subprocess.SubprocessError,
    ) as error:
        print(
            f"Could not validate complete hook reach ({type(error).__name__}); no coverage is claimed.",
            file=sys.stderr,
        )
        sys.exit(1)
