#!/usr/bin/env bats
# Tests for s/postgres/upgrade, which brings a stack's database across to the
# PostgreSQL major version docker-compose.yml names.
#
# A docker stand-in records every call and answers from STUB_* variables, so
# no test reaches Docker. The script is copied into a scratch repository, and
# its dumps go to a scratch data folder. Run with: bats s/tests

# The quoted scripts expand their variables inside the child bash, and bats
# runs each test in its own subshell, so a stub variable set in one never
# reaches another.
# shellcheck disable=SC2016,SC2030,SC2031

bats_require_minimum_version 1.5.0

setup() {
	repo="${BATS_TEST_TMPDIR}/repo"
	bin="${BATS_TEST_TMPDIR}/bin"
	script="${repo}/s/postgres/upgrade"
	log="${BATS_TEST_TMPDIR}/docker.log"
	dumps="${BATS_TEST_TMPDIR}/data/postgres-upgrade"

	mkdir -p "${repo}/s/postgres" "${repo}/s/utils" "${bin}"
	cp "${BATS_TEST_DIRNAME}/../postgres/upgrade" "${script}"
	cp "${BATS_TEST_DIRNAME}/../utils/logging.sh" "${repo}/s/utils/logging.sh"

	cat >"${bin}/docker" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"${BATS_TEST_TMPDIR}/docker.log"
last="${*: -1}"

case "$*" in
	"compose config --format json")
		echo "${STUB_CONFIG}"
		;;
	"volume ls"*)
		if [ -n "${STUB_VOLUME}" ]; then
			echo "${STUB_VOLUME}"
		fi
		;;
	"run --rm --entrypoint sh"*)
		case "${last}" in
			*PG_VERSION*)
				if [ -n "${STUB_DATA}" ]; then
					printf '%s\n' ${STUB_DATA}
				fi
				;;
			*"du -sh"*)
				if [ -n "${STUB_KEPT:-}" ]; then
					echo "${STUB_KEPT}"
				fi
				;;
		esac
		;;
	"run -d"*)
		echo old-container
		;;
	"exec old-container pg_dumpall"*)
		echo "-- dump"
		;;
	*datname*)
		echo postgres
		;;
	"exec old-container psql"*)
		echo "${STUB_ROWS_BEFORE}"
		;;
	"compose exec -T postgres psql"*" -f -")
		cat >/dev/null
		if [ -n "${STUB_RESTORE_ERRORS:-}" ]; then
			echo "${STUB_RESTORE_ERRORS}" >&2
		fi
		;;
	"compose exec -T postgres psql"*)
		echo "${STUB_ROWS_AFTER-${STUB_ROWS_BEFORE}}"
		;;
esac
EOF
	chmod +x "${bin}/docker"

	export PATH="${bin}:${PATH}"
	export TURVA_DATA_DIR="${BATS_TEST_TMPDIR}/data"
	export STUB_CONFIG='{"name": "turva-test", "services": {"postgres": {"image": "postgres:19.0"}}}'
	export STUB_VOLUME="turva-test_postgres_data"
	export STUB_DATA="/var/lib/postgresql/18/docker"
	export STUB_KEPT="47M	/var/lib/postgresql/18/kept-before-19"
	export STUB_ROWS_BEFORE="public.hazards|120"
	export NO_COLOR=1
}

# Run the script with the given answers on standard input, one per line.
answer() {
	local input="$1"
	shift

	run bash -c 'printf "%b" "$1" | "${@:2}"' _ "${input}" "${script}" "$@"
}

# The line of the first docker call matching a pattern, for checking order.
call_line() {
	local pattern="$1"

	grep -n -F -- "${pattern}" "${log}" | head -1 | cut -d: -f1
}

run_folders() {
	find "${dumps}" -mindepth 1 -maxdepth 1 -type d 2>/dev/null
}

@test "data only for the target version changes nothing" {
	export STUB_DATA="/var/lib/postgresql/19/docker"

	run "${script}" --yes </dev/null

	[ "$status" -eq 0 ]
	[[ "$output" == *"Nothing to do"* ]]
	run ! grep -E '^(compose stop|compose up|run -d|compose exec)' "${log}"
}

@test "a volume with no data changes nothing" {
	export STUB_DATA=""

	run "${script}" --yes </dev/null

	[ "$status" -eq 0 ]
	[[ "$output" == *"Nothing to do"* ]]
	run ! grep -E '^(compose stop|compose up|run -d|compose exec)' "${log}"
}

@test "a stack with no volume yet changes nothing" {
	export STUB_VOLUME=""

	run "${script}" --yes </dev/null

	[ "$status" -eq 0 ]
	[[ "$output" == *"has no database yet"* ]]
	run ! grep -E '^(compose stop|run )' "${log}"
}

@test "18 data is dumped, set aside, restored and counted, in that order" {
	run "${script}" --yes </dev/null

	[ "$status" -eq 0 ]
	[[ "$output" == *"Upgraded from PostgreSQL 18 to 19"* ]]
	[ "$(call_line "compose stop")" -lt "$(call_line "run -d")" ]
	[ "$(call_line "run -d")" -lt "$(call_line "pg_dumpall")" ]
	[ "$(call_line "pg_dumpall")" -lt "$(call_line "kept-before-19'")" ]
	[ "$(call_line "kept-before-19'")" -lt "$(call_line "compose up -d --wait postgres")" ]
	[ "$(call_line "compose up -d --wait postgres")" -lt "$(call_line " -f -")" ]
	[ "$(grep -c -F "query_to_xml" "${log}")" -eq 2 ]
}

@test "the dump is written to its own folder, readable only by its owner" {
	run "${script}" --yes </dev/null

	[ "$status" -eq 0 ]
	folder="$(run_folders)"
	[[ "${folder}" == "${dumps}/"*"-postgres-18" ]]
	[ "$(cat "${folder}/dump.sql")" = "-- dump" ]
	[ -z "$(find "${folder}" \( -perm -g=r -o -perm -o=r \) -print)" ]
}

@test "a different row count puts the old data back and keeps the dump" {
	export STUB_ROWS_AFTER="public.hazards|119"

	run "${script}" --yes </dev/null

	[ "$status" -eq 1 ]
	[[ "$output" == *"row counts after the restore differ"* ]]
	[[ "$output" == *"Putting the PostgreSQL 18 data back"* ]]
	grep -q -F "then rm -rf '/var/lib/postgresql/19/docker' && mv '/var/lib/postgresql/18/kept-before-19' '/var/lib/postgresql/18/docker'; fi" "${log}"
	[ -f "$(run_folders)/dump.sql" ]
	run ! grep -F 'rm -rf /var/lib/postgresql/*/kept-before-*' "${log}"
	run ! grep -F "Delete the" <<<"$output"
}

@test "an unexpected restore error puts the old data back" {
	export STUB_RESTORE_ERRORS='psql:<stdin>:9: ERROR:  relation "hazards" does not exist'

	run "${script}" --yes </dev/null

	[ "$status" -eq 1 ]
	[[ "$output" == *"The restore reported errors"* ]]
	[[ "$output" == *'relation "hazards" does not exist'* ]]
	grep -q -F "rm -rf '/var/lib/postgresql/19/docker'" "${log}"
}

@test "the restore's own role error alone still upgrades" {
	export STUB_RESTORE_ERRORS='psql:<stdin>:16: ERROR:  role "postgres" already exists'

	run "${script}" --yes </dev/null

	[ "$status" -eq 0 ]
	[[ "$output" == *"Every table's row count matches"* ]]
	run ! grep -F "rm -rf '/var/lib/postgresql/19/docker'" "${log}"
}

@test "two older versions stop the run before the stack is stopped" {
	export STUB_DATA="/var/lib/postgresql/17/docker /var/lib/postgresql/18/docker"

	run "${script}" --yes </dev/null

	[ "$status" -eq 1 ]
	[[ "$output" == *"more than one older version (17 18)"* ]]
	run ! grep -F "compose stop" "${log}"
}

@test "data straight under the volume's root stops the run before the stack is stopped" {
	export STUB_DATA="/var/lib/postgresql"

	run "${script}" --yes </dev/null

	[ "$status" -eq 1 ]
	[[ "$output" == *"does not know how to upgrade, in /var/lib/postgresql."* ]]
	run ! grep -F "compose stop" "${log}"
}

@test "old and new data side by side stop the run" {
	export STUB_DATA="/var/lib/postgresql/18/docker /var/lib/postgresql/19/docker"

	run "${script}" --yes </dev/null

	[ "$status" -eq 1 ]
	[[ "$output" == *"both PostgreSQL 18 and 19"* ]]
	run ! grep -F "compose stop" "${log}"
}

@test "answering no to carry on changes nothing" {
	answer 'n\n'

	[ "$status" -eq 0 ]
	[[ "$output" == *"Nothing changed"* ]]
	run ! grep -F "compose stop" "${log}"
	[ -z "$(run_folders)" ]
}

@test "yes to both questions at the end deletes the old copy and the dump" {
	answer 'y\ny\ny\n'

	[ "$status" -eq 0 ]
	grep -q -F 'rm -rf /var/lib/postgresql/*/kept-before-*' "${log}"
	[ -z "$(run_folders)" ]
}

@test "no to both questions at the end deletes nothing" {
	answer 'y\nn\nn\n'

	[ "$status" -eq 0 ]
	[[ "$output" == *"Kept the old data"* ]]
	[[ "$output" == *"Kept the dump"* ]]
	run ! grep -F 'rm -rf /var/lib/postgresql/*/kept-before-*' "${log}"
	[ -f "$(run_folders)/dump.sql" ]
}

@test "yes then no deletes only the old copy" {
	answer 'y\ny\nn\n'

	[ "$status" -eq 0 ]
	grep -q -F 'rm -rf /var/lib/postgresql/*/kept-before-*' "${log}"
	[ -f "$(run_folders)/dump.sql" ]
}

@test "--yes answers only carry on, so the first answer is the old copy's" {
	answer 'n\ny\n' --yes

	[ "$status" -eq 0 ]
	run ! grep -F 'rm -rf /var/lib/postgresql/*/kept-before-*' "${log}"
	[ -z "$(run_folders)" ]
}

@test "a closed input after --yes deletes nothing at the end" {
	run "${script}" --yes </dev/null

	[ "$status" -eq 0 ]
	run ! grep -F 'rm -rf /var/lib/postgresql/*/kept-before-*' "${log}"
	[ -f "$(run_folders)/dump.sql" ]
}

@test "--remove-old answered no twice deletes nothing" {
	mkdir -p "${dumps}/20261223T101010Z-postgres-18"

	answer 'n\nn\n' --remove-old

	[ "$status" -eq 0 ]
	[[ "$output" == *"kept-before-19"* ]]
	[[ "$output" == *"20261223T101010Z-postgres-18"* ]]
	run ! grep -F 'rm -rf' "${log}"
	[ -d "${dumps}/20261223T101010Z-postgres-18" ]
}

@test "--remove-old answered yes twice deletes the old copies and every dump" {
	mkdir -p "${dumps}/20261223T101010Z-postgres-18" "${dumps}/20261223T111111Z-postgres-18"

	answer 'y\ny\n' --remove-old

	[ "$status" -eq 0 ]
	grep -q -F 'rm -rf /var/lib/postgresql/*/kept-before-*' "${log}"
	[ -z "$(run_folders)" ]
	[ -d "${dumps}" ]
	run ! grep -E '^(compose stop|run -d)' "${log}"
}

@test "--remove-old with nothing to remove asks nothing" {
	export STUB_KEPT=""

	run "${script}" --remove-old </dev/null

	[ "$status" -eq 0 ]
	[[ "$output" == *"Nothing to remove"* ]]
	run ! grep -F "Delete the" <<<"$output"
}

@test "an unknown argument shows how to use it" {
	run "${script}" --force

	[ "$status" -eq 2 ]
	[[ "$output" == *"Usage: s/postgres/upgrade"* ]]
	[ ! -f "${log}" ]
}
