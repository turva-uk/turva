#!/usr/bin/env bats
# Tests for the message s/up prints when PostgreSQL will not start on an older
# major version's data. A docker stand-in answers from STUB_* variables, so no
# test reaches Docker. Run with: bats s/tests

# Bats runs each test in its own subshell, so a stub variable set in one never
# reaches another.
# shellcheck disable=SC2030,SC2031

bats_require_minimum_version 1.5.0

setup() {
	repo="${BATS_TEST_TMPDIR}/repo"
	bin="${BATS_TEST_TMPDIR}/bin"
	log="${BATS_TEST_TMPDIR}/docker.log"

	mkdir -p "${repo}/s/utils" "${repo}/frontend" "${bin}"
	cp "${BATS_TEST_DIRNAME}/../up" "${repo}/s/up"
	cp "${BATS_TEST_DIRNAME}/../utils/frontend-directory.sh" "${repo}/s/utils/frontend-directory.sh"

	cat >"${bin}/docker" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"${BATS_TEST_TMPDIR}/docker.log"

case "$*" in
	"compose up --detach --wait"*)
		exit "${STUB_UP_STATUS}"
		;;
	"compose ps"*)
		echo "${STUB_STATE}"
		;;
	"compose logs"*)
		echo "${STUB_LOGS}"
		;;
esac
EOF
	chmod +x "${bin}/docker"

	export PATH="${bin}:${PATH}" CI=true
	export STUB_UP_STATUS=1
	export STUB_STATE=exited
	export STUB_LOGS='       This is usually the result of upgrading the Docker image without
       upgrading the underlying database using "pg_upgrade" (which requires both
       versions).'
}

@test "old data in the volume names the upgrade command" {
	run --separate-stderr "${repo}/s/up" -d

	[ "$status" -eq 1 ]
	[[ "$stderr" == *"PostgreSQL could not start"* ]]
	[[ "$stderr" == *"Run ./s/postgres/upgrade"* ]]
}

@test "the exit status is Compose's own" {
	export STUB_UP_STATUS=3

	run "${repo}/s/up" -d

	[ "$status" -eq 3 ]
}

@test "any other failure prints no upgrade message" {
	export STUB_LOGS="database system is ready to accept connections"

	run "${repo}/s/up" -d

	[ "$status" -eq 1 ]
	run ! grep -F "PostgreSQL could not start" <<<"$output"
}

@test "a running postgres is never blamed, whatever its log holds" {
	export STUB_STATE=running

	run "${repo}/s/up" -d

	[ "$status" -eq 1 ]
	run ! grep -F "PostgreSQL could not start" <<<"$output"
	run ! grep -F "compose logs" "${log}"
}

@test "a stack that starts never reads the logs" {
	export STUB_UP_STATUS=0

	run "${repo}/s/up" -d

	[ "$status" -eq 0 ]
	run ! grep -E "compose (ps|logs)" "${log}"
}
