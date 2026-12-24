#!/usr/bin/env bats
# Test manual source resolution and the fail-closed deployment sequence.
# No command in this suite reaches GitHub, SSH, Kubernetes or Docker.

bats_require_minimum_version 1.5.0

setup() {
	root="$(cd "${BATS_TEST_DIRNAME}/../.." && pwd)"
	export DEPLOY_ROOT="$root"
	export DEPLOY_LOG="${BATS_TEST_TMPDIR}/deployment.log"
	export SECRET_KEYS='DB_PASSWORD POSTGRES_PASSWORD SCANNER_ALERT_EMAILS SECRET_KEY SMTP_FROM_ADDRESS SMTP_HOST SMTP_PASSWORD SMTP_USER'

	# The server's installed copies, as the deploy script finds them.
	export CHART_DIR="${BATS_TEST_TMPDIR}/chart"
	export SCRIPT_COPY="${BATS_TEST_TMPDIR}/deploy"
	export STATE_DIR="${BATS_TEST_TMPDIR}/state"
	cp -r "${root}/helm/turva" "${CHART_DIR}"
	cp "${root}/s/deployment/apply-test" "${SCRIPT_COPY}"
	cat >"${BATS_TEST_TMPDIR}/resolve.py" <<'PY'
import os, runpy, sys
module = runpy.run_path(os.path.join(os.environ['DEPLOY_ROOT'], 's/deployment/resolve-test.py'))
sha = 'a' * 40
pr = {'state': 'open', 'head': {'repo': {'full_name': 'turva-uk/turva'}, 'sha': sha}}
branch = {'ref': 'refs/heads/feature/test', 'object': {'type': 'commit', 'sha': sha}}
mode = sys.argv[1]
if mode == 'fork': pr['head']['repo']['full_name'] = 'someone/else'
if mode == 'closed': pr['state'] = 'closed'
if mode == 'malformed': pr['head']['sha'] = 'not-a-sha'
if mode == 'tag': branch['ref'] = 'refs/tags/feature/test'
resolve = module['resolve']
args = ('', '12') if mode in {'pr','fork','closed','malformed'} else ('feature/test','')
if mode == 'both': args = ('feature/test','12')
if mode == 'neither': args = ('','')
if mode == 'bad-pr': args = ('','12; touch bad')
print(resolve(*args, lambda path: pr if path.startswith('pulls/') else branch))
PY
	# The receiver, with a stand-in deploy script and k3s, and its lock in the
	# scratch folder. PAUSED makes the deploy script's pause check answer 3.
	export STUB_BIN="${BATS_TEST_TMPDIR}/bin"
	mkdir -p "${STUB_BIN}"
	cat >"${STUB_BIN}/deploy" <<'EOF'
#!/usr/bin/env bash
echo "deploy $*" >>"$DEPLOY_LOG"
if [ "$1" = pause-check ] && [ "${PAUSED:-}" = yes ]; then exit 3; fi
EOF
	cat >"${STUB_BIN}/k3s" <<'EOF'
#!/usr/bin/env bash
echo "k3s $*" >>"$DEPLOY_LOG"
if [[ "$*" == *"images list"* ]]; then
	sha=$(printf 'a%.0s' {1..40})
	echo "localhost/turva-web:${sha}"
	echo "localhost/turva-frontend:${sha}"
fi
EOF
	chmod +x "${STUB_BIN}/deploy" "${STUB_BIN}/k3s"
	cat >"${BATS_TEST_TMPDIR}/receive" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
source "$DEPLOY_ROOT/s/deployment/receive-test"
PATH="$STUB_BIN:$PATH"
RECEIVE_DEPLOY="$STUB_BIN/deploy"
RECEIVE_LOCK="$BATS_TEST_TMPDIR/deploy.lock"
main "$@"
EOF
	cat >"${BATS_TEST_TMPDIR}/orchestrate" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
source "$DEPLOY_ROOT/s/deployment/apply-test"
TEST_CHART="$CHART_DIR"
TEST_DEPLOY="$SCRIPT_COPY"
TEST_STATE="$STATE_DIR"
TEST_STOP_WAIT=10
sleep() {
	echo "sleep $*" >>"$DEPLOY_LOG"
}
# A scheduled reminders run, for the MODE that asks for one: running from the
# start until asked twice, never stopping, or starting after the first upgrade.
reminders_run() {
	local seen="$BATS_TEST_TMPDIR/reminders-seen"
	local count

	count=$(cat "$seen" 2>/dev/null || echo 0)
	echo $((count + 1)) >"$seen"
	case "${MODE:-}" in
	scheduled-run) [ "$count" -lt 2 ] && echo pod/turva-reminders-1 ;;
	stuck-run) echo pod/turva-reminders-1 ;;
	late-run) [ -e "$BATS_TEST_TMPDIR/upgraded" ] && [ "$count" -lt 3 ] && echo pod/turva-reminders-2 ;;
	esac
	return 0
}
# A reminders Job whose pod has not been made yet, for MODE=job-before-pod:
# unfinished for two looks, then complete.
reminders_job() {
	local seen="$BATS_TEST_TMPDIR/jobs-seen"
	local count

	count=$(cat "$seen" 2>/dev/null || echo 0)
	echo $((count + 1)) >"$seen"
	if [ "${MODE:-}" = job-before-pod ]; then
		if [ "$count" -lt 2 ]; then
			echo "turva-reminders-3 "
		else
			echo "turva-reminders-3 SuccessCriteriaMet Complete"
		fi
	fi
	echo "turva-reminders-0 FailureTarget Failed"
	return 0
}
k3s() {
	echo "k3s $*" >>"$DEPLOY_LOG"
	if [[ "$*" == *"get jobs -l app=turva-reminders "* ]]; then
		reminders_job
		return 0
	elif [[ "$*" == *"get pods -l app=turva-reminders "* ]]; then
		reminders_run
		return 0
	elif [[ "$*" == *"get pods -l app=turva-scanner-watch "* ]]; then
		if [ "${MODE:-}" = runs-read-error ]; then return 1; fi
		return 0
	elif [[ "$*" == *"get secret"* ]]; then
		# shellcheck disable=SC2086
		printf '%s\n' ${SECRET_KEYS}
	elif [[ "$*" == *"get deployment"* ]]; then
		if [ "${MODE:-}" = read-error ]; then return 1; fi
		echo deployment/fake
	elif [[ "$*" == *"get pods"* ]]; then
		if [[ "$*" == *"app=turva-migrate"* ]]; then
			if [ "${MODE:-}" = pending-migration ]; then echo pod/old-migration; fi
		elif [ "${MODE:-}" = stuck-writer ]; then echo pod/old-writer
		fi
	elif [[ "$*" == *"wait --for=delete"* ]] && [ "${MODE:-}" = stuck-writer ]; then
		return 1
	fi
	return 0
}
helm() {
	echo "helm $*" >>"$DEPLOY_LOG"
	touch "$BATS_TEST_TMPDIR/upgraded"
	if [[ "$*" == *"migrate=true"* ]] && [ "${MODE:-}" = migration-error ]; then return 1; fi
}
expected="${EXPECTED:-$(controls_hash "$TEST_CHART" "$TEST_DEPLOY")}"
deploy_test aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa "$expected" "${KIND:-main}"
SH
}

@test "a branch resolves to its exact commit" {
	run python3 "${BATS_TEST_TMPDIR}/resolve.py" branch
	[ "$status" -eq 0 ]
	[ "$output" = aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ]
}

@test "an open same-repository PR resolves to its head commit" {
	run python3 "${BATS_TEST_TMPDIR}/resolve.py" pr
	[ "$status" -eq 0 ]
	[ "$output" = aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ]
}

@test "deployment environment must already exist with only the main branch permitted" {
	python3 - "$root" <<'PY'
import runpy, sys
module = runpy.run_path(sys.argv[1] + '/s/deployment/resolve-test.py')
check = module['check_environment']
environment = {'deployment_branch_policy': {'protected_branches': False, 'custom_branch_policies': True}}
policies = {'total_count': 1, 'branch_policies': [{'name': 'main', 'type': 'branch'}]}
check(lambda path: policies if '?' in path else environment)
for invalid in [
    {'total_count': 1, 'branch_policies': [{'name': '*', 'type': 'branch'}]},
    {'total_count': 1, 'branch_policies': [{'name': 'main', 'type': 'tag'}]},
    {'total_count': 0, 'branch_policies': []},
    {'total_count': 2, 'branch_policies': [{'name': 'main', 'type': 'branch'}]},
]:
    try:
        check(lambda path: invalid if '?' in path else environment)
    except ValueError:
        pass
    else:
        raise AssertionError('An unsafe environment policy was accepted')
try:
    check(lambda path: {'deployment_branch_policy': None})
except ValueError:
    pass
else:
    raise AssertionError('An unprotected environment was accepted')
PY
}

@test "forks closed PRs malformed identities and tag substitution are refused" {
	for mode in fork closed malformed tag both neither bad-pr; do
		run python3 "${BATS_TEST_TMPDIR}/resolve.py" "$mode"
		[ "$status" -ne 0 ]
	done
}

@test "invalid SSH receiver commands fail before locks uploads or deployment" {
	local sha
	local hash

	sha=$(printf 'a%.0s' {1..40})
	hash=$(printf 'b%.0s' {1..64})

	for command in 'deploy main; whoami' "deploy ${sha} ${hash}" "deploy ${sha} ${hash} not-a-hash main" "deploy ${sha} ${hash} ${hash} nightly" "deploy ${sha} ${hash} ${hash} main; whoami"; do
		run bash "$root/s/deployment/receive-test" "${command}"

		[ "$status" -eq 2 ]
		[[ "$output" == *"Only deploy"* ]]
	done
}

@test "invalid application identities cannot invoke Helm" {
	run bash "$root/s/deployment/apply-test" --anything
	[ "$status" -eq 2 ]
}

@test "Helm exceptions do not exempt chart values or other YAML templates" {
	python3 - "$root" <<'PY'
import runpy, sys
module = runpy.run_path(sys.argv[1] + '/s/floors/reach.py')
for rule in module['RULES']:
    if rule.hook_id in {'check-yaml', 'prettier'}:
        assert not rule.wanted('helm/turva/templates/web.yaml')
        assert rule.wanted('helm/turva/values.yaml')
        assert rule.wanted('helm/turva/Chart.yaml')
        assert rule.wanted('app/templates/config.yaml')
PY
}

@test "writers stop before infrastructure migrations and serving" {
	run bash "${BATS_TEST_TMPDIR}/orchestrate"
	[ "$status" -eq 0 ]
	python3 - "$DEPLOY_LOG" <<'PY'
import sys
lines = open(sys.argv[1]).read().splitlines()
first = next(i for i, line in enumerate(lines) if line.startswith('helm '))
assert any('scale deployment turva-web --replicas=0' in line for line in lines[:first])
helm = [line for line in lines if line.startswith('helm ')]
assert len(helm) == 3
assert 'serving=false' in helm[0] and 'migrate=false' in helm[0]
assert 'serving=false' in helm[1] and 'migrate=true' in helm[1]
assert 'serving=true' in helm[2] and 'migrate=false' in helm[2]
assert '--wait=hookOnly' in helm[0]
assert all('--wait-for-jobs' in line for line in helm[1:])
assert all('--rollback' not in line for line in helm)
PY
}

@test "the malware scanner is ready before migrations and serving" {
	run bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 0 ]
	python3 - "$DEPLOY_LOG" <<'PY'
import sys
lines = open(sys.argv[1]).read().splitlines()
helm = [i for i, line in enumerate(lines) if line.startswith('helm ')]
waits = [i for i, line in enumerate(lines) if 'rollout status deployment/turva-clamav --timeout=15m' in line]
assert len(waits) == 1
assert helm[0] < waits[0] < helm[1]
PY
}

@test "a scheduled run is asked to stop and waited for, never deleted, before anything stops" {
	run env MODE=scheduled-run bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 0 ]
	python3 - "$DEPLOY_LOG" <<'PY'
import sys
lines = open(sys.argv[1]).read().splitlines()
asked = [i for i, line in enumerate(lines) if 'exec pod/turva-reminders-1 -c web --' in line]
assert asked, lines
assert 'os.kill(1, signal.SIGTERM)' in lines[asked[0]]
scaled = next(i for i, line in enumerate(lines) if 'scale deployment' in line)
waited = [i for i, line in enumerate(lines) if line.startswith('sleep ')]
assert asked[0] < waited[0] < scaled
assert not any(' delete ' in line for line in lines)
PY
}

@test "a run that starts before the CronJobs are suspended is stopped before the migration" {
	run env MODE=late-run bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 0 ]
	python3 - "$DEPLOY_LOG" <<'PY'
import sys
lines = open(sys.argv[1]).read().splitlines()
helm = [i for i, line in enumerate(lines) if line.startswith('helm ')]
asked = [i for i, line in enumerate(lines) if 'exec pod/turva-reminders-2' in line]
assert asked
assert helm[0] < asked[0] and asked[-1] < helm[1]
assert 'migrate=true' in lines[helm[1]]
PY
}

@test "a Job whose pod is not made yet is waited for, and a finished one is not" {
	run env MODE=job-before-pod bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 0 ]
	python3 - "$DEPLOY_LOG" <<'PY'
import sys
lines = open(sys.argv[1]).read().splitlines()
asked = [i for i, line in enumerate(lines) if 'exec job/turva-reminders-3 -c web' in line]
scaled = next(i for i, line in enumerate(lines) if 'scale deployment' in line)
waited = [i for i, line in enumerate(lines) if line.startswith('sleep ')]
assert asked and waited
assert asked[0] < waited[0] < scaled
assert not any('turva-reminders-0' in line and ' exec ' in line for line in lines)
PY
}

@test "a scheduled run that never stops fails the deployment with the site still up" {
	run env MODE=stuck-run bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -ne 0 ]
	[[ "$output" == *"A scheduled run did not stop: pod/turva-reminders-1"* ]]
	run grep -qE '^helm |scale deployment| delete ' "$DEPLOY_LOG"
	[ "$status" -eq 1 ]
}

@test "with no scheduled run, nothing is asked or waited for" {
	run bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 0 ]
	run grep -qE ' exec |^sleep ' "$DEPLOY_LOG"
	[ "$status" -eq 1 ]
}

@test "a failed read of the scheduled runs stops the deployment before anything stops" {
	run env MODE=runs-read-error bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -ne 0 ]
	run grep -qE '^helm |scale deployment' "$DEPLOY_LOG"
	[ "$status" -eq 1 ]
}

@test "a failed migration never starts serving or rolls back automatically" {
	run env MODE=migration-error bash "${BATS_TEST_TMPDIR}/orchestrate"
	[ "$status" -ne 0 ]
	run grep -q 'serving=true' "$DEPLOY_LOG"
	[ "$status" -eq 1 ]
}

@test "cluster read failures and old writers prevent any Helm change" {
	for mode in read-error stuck-writer pending-migration; do
		: >"$DEPLOY_LOG"
		run env MODE="$mode" bash "${BATS_TEST_TMPDIR}/orchestrate"
		[ "$status" -ne 0 ]
		run grep -q '^helm ' "$DEPLOY_LOG"
		[ "$status" -eq 1 ]
	done
}

@test "the controls hash is the same for the same files and changes with any of them" {
	local first
	local again

	first=$(bash "$root/s/deployment/apply-test" controls-hash "${CHART_DIR}" "${SCRIPT_COPY}")
	again=$(bash "$root/s/deployment/apply-test" controls-hash "${CHART_DIR}" "${SCRIPT_COPY}")
	chmod -R go-w "${CHART_DIR}"

	run bash "$root/s/deployment/apply-test" controls-hash "${CHART_DIR}" "${SCRIPT_COPY}"

	[[ "$first" =~ ^[0-9a-f]{64}$ ]]
	[ "$first" = "$again" ]
	[ "$output" = "$first" ]
	for changed in templates/web.yaml values.yaml files/clamd.conf; do
		cp "${CHART_DIR}/${changed}" "${BATS_TEST_TMPDIR}/original"
		echo '# changed' >>"${CHART_DIR}/${changed}"
		run bash "$root/s/deployment/apply-test" controls-hash "${CHART_DIR}" "${SCRIPT_COPY}"
		[ "$status" -eq 0 ]
		[ "$output" != "$first" ]
		cp "${BATS_TEST_TMPDIR}/original" "${CHART_DIR}/${changed}"
	done
	echo '# changed' >>"${SCRIPT_COPY}"
	run bash "$root/s/deployment/apply-test" controls-hash "${CHART_DIR}" "${SCRIPT_COPY}"
	[ "$output" != "$first" ]
}

@test "a new file in the chart changes the controls hash" {
	local first

	first=$(bash "$root/s/deployment/apply-test" controls-hash "${CHART_DIR}" "${SCRIPT_COPY}")
	touch "${CHART_DIR}/templates/extra.yaml"

	run bash "$root/s/deployment/apply-test" controls-hash "${CHART_DIR}" "${SCRIPT_COPY}"

	[ "$status" -eq 0 ]
	[ "$output" != "$first" ]
}

@test "a chart or deploy script that differs from main stops nothing" {
	run env EXPECTED="$(printf '0%.0s' {1..64})" bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 1 ]
	[[ "$output" == *"differs from main"* ]]
	run ! grep -qE 'scale|^helm ' "$DEPLOY_LOG"
}

@test "a Secret without a key the chart reads stops nothing" {
	run env SECRET_KEYS='DB_PASSWORD POSTGRES_PASSWORD SECRET_KEY SMTP_FROM_ADDRESS SMTP_HOST SMTP_PASSWORD SMTP_USER' bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 1 ]
	[[ "$output" == *"lacks SCANNER_ALERT_EMAILS"* ]]
	[[ "$output" == *"Nothing was stopped."* ]]
	run ! grep -qE 'scale|^helm ' "$DEPLOY_LOG"
}

@test "a Secret without the SMTP login stops nothing" {
	run env SECRET_KEYS='DB_PASSWORD POSTGRES_PASSWORD SCANNER_ALERT_EMAILS SECRET_KEY' bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 1 ]
	[[ "$output" == *"lacks SMTP_FROM_ADDRESS SMTP_HOST SMTP_PASSWORD SMTP_USER."* ]]
	[[ "$output" == *"Nothing was stopped."* ]]
	run ! grep -qE 'scale|^helm ' "$DEPLOY_LOG"
}

@test "an unknown kind of deployment or a malformed hash stops nothing" {
	for args in "$(printf 'a%.0s' {1..40}) $(printf 'b%.0s' {1..64}) nightly" "$(printf 'a%.0s' {1..40}) not-a-hash main" "$(printf 'a%.0s' {1..40})"; do
		# shellcheck disable=SC2086
		run bash "$root/s/deployment/apply-test" ${args}

		[ "$status" -eq 2 ]
		[[ "$output" == *"Usage: apply-test"* ]]
	done
}

@test "the pause check answers 3 only for an automatic deployment while paused" {
	mkdir -p "${STATE_DIR}"

	run bash -c 'source "$1"; TEST_STATE="$2"; check_pause automatic' _ "$root/s/deployment/apply-test" "${STATE_DIR}"
	[ "$status" -eq 0 ]

	echo aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa >"${STATE_DIR}/paused"
	run bash -c 'source "$1"; TEST_STATE="$2"; check_pause automatic' _ "$root/s/deployment/apply-test" "${STATE_DIR}"
	[ "$status" -eq 3 ]
	[[ "$output" == *"Automatic deploys are paused"* ]]

	for kind in main other; do
		run bash -c 'source "$1"; TEST_STATE="$2"; check_pause "$3"' _ "$root/s/deployment/apply-test" "${STATE_DIR}" "${kind}"
		[ "$status" -eq 0 ]
	done
}

@test "the pause-check mode refuses an unknown kind" {
	run bash "$root/s/deployment/apply-test" pause-check nightly

	[ "$status" -eq 2 ]
	[[ "$output" == *"Usage: apply-test pause-check"* ]]
}

@test "an automatic deployment while paused touches nothing" {
	mkdir -p "${STATE_DIR}"
	echo aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa >"${STATE_DIR}/paused"

	run env KIND=automatic bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 3 ]
	[ ! -e "$DEPLOY_LOG" ]
}

@test "a branch deployed by hand pauses automatic deployments before anything stops, even when it fails" {
	run env KIND=other MODE=migration-error bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -ne 0 ]
	[ "$(cat "${STATE_DIR}/paused")" = aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ]
	[ "$(stat -c %a "${STATE_DIR}")" = 700 ]
}

@test "main deployed by hand ends the pause and an automatic deployment then runs" {
	mkdir -p "${STATE_DIR}"
	echo aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa >"${STATE_DIR}/paused"

	run env KIND=main bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 0 ]
	[ ! -e "${STATE_DIR}/paused" ]

	run env KIND=automatic bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 0 ]
	[[ "$output" == *"Turva test deployment ready"* ]]
}

@test "a refused deployment of a branch does not pause automatic deployments" {
	run env KIND=other EXPECTED="$(printf '0%.0s' {1..64})" bash "${BATS_TEST_TMPDIR}/orchestrate"

	[ "$status" -eq 1 ]
	[ ! -e "${STATE_DIR}/paused" ]
}

@test "the receiver stops a paused automatic deployment before reading the upload" {
	local archive="${BATS_TEST_TMPDIR}/images.tar"
	local command

	echo images >"${archive}"
	command="deploy $(printf 'a%.0s' {1..40}) $(sha256sum "${archive}" | cut -d' ' -f1) $(printf 'c%.0s' {1..64}) automatic"

	run env PAUSED=yes bash "${BATS_TEST_TMPDIR}/receive" "${command}" <"${archive}"

	[ "$status" -eq 3 ]
	[ "$(cat "$DEPLOY_LOG")" = 'deploy pause-check automatic' ]
}

@test "the receiver hands the commit, the controls hash and the kind to the deploy script" {
	local archive="${BATS_TEST_TMPDIR}/images.tar"
	local sha
	local digest
	local controls

	echo images >"${archive}"
	sha=$(printf 'a%.0s' {1..40})
	digest=$(sha256sum "${archive}" | cut -d' ' -f1)
	controls=$(printf 'c%.0s' {1..64})

	run bash "${BATS_TEST_TMPDIR}/receive" "deploy ${sha} ${digest} ${controls} other" <"${archive}"

	[ "$status" -eq 0 ]
	[ "$(head -n 1 "$DEPLOY_LOG")" = 'deploy pause-check other' ]
	[ "$(tail -n 1 "$DEPLOY_LOG")" = "deploy ${sha} ${controls} other" ]
	grep -q "images import --local --base-name localhost/turva-web:${sha}" "$DEPLOY_LOG"
}

@test "the receiver refuses an archive whose digest does not match" {
	local archive="${BATS_TEST_TMPDIR}/images.tar"

	echo images >"${archive}"

	run bash "${BATS_TEST_TMPDIR}/receive" "deploy $(printf 'a%.0s' {1..40}) $(printf 'd%.0s' {1..64}) $(printf 'c%.0s' {1..64}) main" <"${archive}"

	[ "$status" -ne 0 ]
	run ! grep -q "deploy $(printf 'a%.0s' {1..40})" "$DEPLOY_LOG"
}

@test "the commit CI passed on main deploys only while main still points at it" {
	cat >"${BATS_TEST_TMPDIR}/commit.py" <<'EOF'
import os, runpy, sys
module = runpy.run_path(os.path.join(os.environ['DEPLOY_ROOT'], 's/deployment/resolve-test.py'))
resolve = module['resolve']
tip = 'a' * 40
main = {'ref': 'refs/heads/main', 'object': {'type': 'commit', 'sha': tip}}
def fetch(path):
    assert path == 'git/ref/heads/main', path
    return main
print(resolve('', '', fetch, sys.argv[1]))
EOF

	run python3 "${BATS_TEST_TMPDIR}/commit.py" "$(printf 'a%.0s' {1..40})"

	[ "$status" -eq 0 ]
	[ "$output" = "$(printf 'a%.0s' {1..40})" ]

	run python3 "${BATS_TEST_TMPDIR}/commit.py" "$(printf 'b%.0s' {1..40})"

	[ "$status" -eq 0 ]
	[ -z "$output" ]
}

@test "a malformed commit, or a commit with a branch or PR as well, is refused" {
	cat >"${BATS_TEST_TMPDIR}/commit-refused.py" <<'EOF'
import os, runpy
module = runpy.run_path(os.path.join(os.environ['DEPLOY_ROOT'], 's/deployment/resolve-test.py'))
resolve = module['resolve']
main = {'ref': 'refs/heads/main', 'object': {'type': 'commit', 'sha': 'a' * 40}}
for args in [('', '', 'not-a-sha'), ('', '', 'A' * 40), ('main', '', 'a' * 40), ('', '12', 'a' * 40)]:
    try:
        resolve(args[0], args[1], lambda path: main, args[2])
    except ValueError:
        continue
    raise AssertionError(f'{args} was accepted')
EOF

	run python3 "${BATS_TEST_TMPDIR}/commit-refused.py"

	[ "$status" -eq 0 ]
}
