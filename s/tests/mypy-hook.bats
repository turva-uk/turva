#!/usr/bin/env bats
# Keep the type checker's declared runtime/test versions aligned with the
# application locks, and its production/test-body checks enabled. No tool runs
# or packages are installed here; the normal hook executes mypy separately.

@test "the mypy environment declares each storage and test dependency at its locked version" {
	run python3 - "${BATS_TEST_DIRNAME}/../.." <<'PY'
from pathlib import Path
import re, sys, yaml
root = Path(sys.argv[1])
manifest = yaml.safe_load((root / '.pre-commit-config.yaml').read_text())
hook = next(hook for repo in manifest['repos'] for hook in repo['hooks'] if hook['id'] == 'mypy')
locked = dict(re.findall(r'^([a-z0-9-]+)(?:\[[^]]*\])?==([^\s]+)$', (root / 'app/requirements.dev.txt').read_text(), re.M))
declared = dict(package.lower().split('==', 1) for package in hook['additional_dependencies'])
for package in ('jinja2', 'lxml', 'markupsafe', 'pyyaml', 'pdfminer-six', 'pdfplumber', 'pytest', 'python-docx', 'typing-extensions', 'django'):
    assert declared.get(package) == locked[package], (package, declared.get(package), locked[package])
assert 'types-pyyaml' in declared
assert 'django-stubs' in declared and 'pre-commit' in declared
assert declared['django-stubs'].split('.')[:2] == declared['django'].split('.')[:2]
PY
	[ "$status" -eq 0 ]
}

@test "the enforced scope and storage tests remain strict without relaxed overrides" {
	run python3 - "${BATS_TEST_DIRNAME}/../.." <<'PY'
from pathlib import Path
import sys, tomllib
config = tomllib.loads((Path(sys.argv[1]) / 'pyproject.toml').read_text())['tool']['mypy']
assert config['strict'] is True and config['files'] == ['safety_file', 'demo', 'manage.py', 's']
assert config['explicit_package_bases'] is True
assert not config.get('plugins')
assert not config.get('follow_imports') == 'skip'
overrides = config.get('overrides', [])
assert overrides == [{'module': 'pre_commit.*', 'follow_untyped_imports': True}]
assert not config.get('ignore_errors', False)
assert not config.get('ignore_missing_imports', False)
for option in ('disallow_untyped_defs', 'disallow_incomplete_defs', 'disallow_untyped_calls', 'check_untyped_defs'):
    assert config.get(option, True) is True
PY
	[ "$status" -eq 0 ]
}

@test "the plugin-enabled Django baseline stays separate from enforced typing" {
	run python3 - "${BATS_TEST_DIRNAME}/../.." <<'PY'
from pathlib import Path
import sys, tomllib
root = Path(sys.argv[1])
normal = tomllib.loads((root / 'pyproject.toml').read_text())
baseline = tomllib.loads((root / 'specifications/app-typing-baseline.toml').read_text())['tool']
assert 'django-stubs' not in normal.get('tool', {})
assert baseline['mypy']['files'] == ['app']
assert baseline['mypy']['strict'] is False
assert baseline['mypy']['plugins'] == ['mypy_django_plugin.main', 'mypy_drf_plugin.main']
assert baseline['django-stubs']['django_settings_module'] == 'app.config.settings'
assert (root / 'specifications/app-typing-plan.md').is_file()
PY
	[ "$status" -eq 0 ]
}

@test "the typed pre-commit API matches the supported developer-tool baseline" {
	run python3 - "${BATS_TEST_DIRNAME}/../.." <<'PY'
from pathlib import Path
import sys, tomllib, yaml
root = Path(sys.argv[1])
manifest = yaml.safe_load((root / '.pre-commit-config.yaml').read_text())
hook = next(hook for repo in manifest['repos'] for hook in repo['hooks'] if hook['id'] == 'mypy')
declared = dict(package.lower().split('==', 1) for package in hook['additional_dependencies'])
config = tomllib.loads((root / 'pyproject.toml').read_text())
assert f"pre-commit>={declared['pre-commit']}" in config['dependency-groups']['dev']
PY
	[ "$status" -eq 0 ]
}
