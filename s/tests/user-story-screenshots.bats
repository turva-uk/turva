#!/usr/bin/env bats
# Exercise the user story screenshot run with a copied script and stand-ins.
# No Docker stack starts, no browser opens and no demo is built.
bats_require_minimum_version 1.5.0

setup() {
	repo="${BATS_TEST_TMPDIR}/repo"
	bin="${BATS_TEST_TMPDIR}/bin"
	mkdir -p "${repo}/s/user-stories" "${repo}/s/utils" "${repo}/frontend" "${bin}"
	cp "${BATS_TEST_DIRNAME}/../user-stories/screenshots" "${repo}/s/user-stories/screenshots"
	cp "${BATS_TEST_DIRNAME}/../user-stories/throwaway-stack.sh" "${repo}/s/user-stories/throwaway-stack.sh"
	cp "${BATS_TEST_DIRNAME}/../utils/frontend-directory.sh" "${repo}/s/utils/frontend-directory.sh"

	# Each stand-in records what it was asked, with the settings the run
	# exported, and docker also says whether the data folder is there.
	cat >"${bin}/docker" <<'EOF'
#!/usr/bin/env bash
printf '%s project=%s data=%s web=%s frontend=%s\n' "$*" "${COMPOSE_PROJECT_NAME:-}" \
	"${TURVA_DATA_DIR:-}" "${TURVA_WEB_PORT:-}" "${TURVA_FRONTEND_PORT:-}" \
	>>"${BATS_TEST_TMPDIR}/docker.log"
printf '%s\n' "${TURVA_DATA_DIR:-}" >"${BATS_TEST_TMPDIR}/data-dir"
EOF
	cat >"${bin}/python3" <<'EOF'
#!/usr/bin/env bash
if [ "${1:-}" = "-" ]; then
	echo "8101 5191 5501 8201"
	exit 0
fi
printf '%s\n' "$*" >>"${BATS_TEST_TMPDIR}/python.log"
EOF
	cat >"${bin}/curl" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"${BATS_TEST_TMPDIR}/curl.log"
EOF
	cat >"${bin}/npx" <<'EOF'
#!/usr/bin/env bash
printf '%s base=%s cwd=%s\n' "$*" "${E2E_BASE_URL:-}" "$(basename "$PWD")" >>"${BATS_TEST_TMPDIR}/npx.log"
printf '%s\n' "${USER_STORY_DEMO_PASSWORD:-}" >"${BATS_TEST_TMPDIR}/demo-password"
exit "${NPX_EXIT:-0}"
EOF
	cat >"${bin}/pdftoppm" <<'EOF'
#!/usr/bin/env bash
EOF
	chmod +x "${bin}/docker" "${bin}/python3" "${bin}/curl" "${bin}/npx" "${bin}/pdftoppm"
	# The run's own folder goes beneath the test's, never /tmp.
	export PATH="${bin}:${PATH}" TMPDIR="${BATS_TEST_TMPDIR}"
}

@test "a run starts its own project, on free ports and its own folder" {
	run "${repo}/s/user-stories/screenshots"

	[ "$status" -eq 0 ]
	first="$(sed -n 1p "${BATS_TEST_TMPDIR}/docker.log")"
	[[ "$first" == "compose up --detach --build --wait web frontend project=turva-user-stories-"* ]]
	[[ "$first" == *" web=8101 frontend=5191" ]]
	[[ "$first" != *"data=${repo}/.turva-data"* ]]
	[[ "$first" == *"data=/"* ]]
}

@test "a run migrates, then builds the demo into its own folder and adopts it" {
	run "${repo}/s/user-stories/screenshots"

	[ "$status" -eq 0 ]
	grep -q "^compose exec -T web python manage.py migrate --noinput " "${BATS_TEST_TMPDIR}/docker.log"
	grep -q "^compose exec -T web python manage.py seed_demo --password turva-demo-local " "${BATS_TEST_TMPDIR}/docker.log"
	data="$(cat "${BATS_TEST_TMPDIR}/data-dir")"
	[ "$(cat "${BATS_TEST_TMPDIR}/python.log")" = "demo/build.py ${data}/safety-files/demo-bp-at-home" ]
}

@test "a run provisions the demo organisation, with the demo CSO as administrator" {
	run "${repo}/s/user-stories/screenshots"

	[ "$status" -eq 0 ]
	grep -q "^compose exec -T web python manage.py provision_organisation --name Riverbank Health Federation --administrator a.patel@riverbank.example.nhs.uk " "${BATS_TEST_TMPDIR}/docker.log"
}

@test "a run photographs from the throwaway frontend, passing its arguments on" {
	run "${repo}/s/user-stories/screenshots" cso-adds-a-hazard

	[ "$status" -eq 0 ]
	[ "$(cat "${BATS_TEST_TMPDIR}/npx.log")" = "playwright test --config playwright.user-stories.config.ts cso-adds-a-hazard base=http://127.0.0.1:5191 cwd=frontend" ]
}

@test "a run tells the stories the demo account's password it set" {
	run "${repo}/s/user-stories/screenshots"

	[ "$status" -eq 0 ]
	[ "$(cat "${BATS_TEST_TMPDIR}/demo-password")" = "turva-demo-local" ]
}

@test "a run takes its stack down and deletes its folder" {
	run "${repo}/s/user-stories/screenshots"

	[ "$status" -eq 0 ]
	[[ "$(tail -n 1 "${BATS_TEST_TMPDIR}/docker.log")" == "compose down --volumes --remove-orphans "* ]]
	[ ! -e "$(cat "${BATS_TEST_TMPDIR}/data-dir")" ]
}

@test "a failed run still takes its stack down and deletes its folder" {
	export NPX_EXIT=3

	run "${repo}/s/user-stories/screenshots"

	[ "$status" -eq 3 ]
	[[ "$(tail -n 1 "${BATS_TEST_TMPDIR}/docker.log")" == "compose down --volumes --remove-orphans "* ]]
	[ ! -e "$(cat "${BATS_TEST_TMPDIR}/data-dir")" ]
}

@test "a run without pdftoppm stops before it starts a stack, naming it" {
	bare="${BATS_TEST_TMPDIR}/bare"
	mkdir -p "${bare}"
	ln -s "$(command -v bash)" "${bare}/bash"
	ln -s "$(command -v dirname)" "${bare}/dirname"
	ln -s "${bin}/docker" "${bare}/docker"

	PATH="${bare}" run "${repo}/s/user-stories/screenshots"

	[ "$status" -eq 1 ]
	[[ "$output" == *"pdftoppm is not installed. Install poppler-utils"* ]]
	[ ! -e "${BATS_TEST_TMPDIR}/docker.log" ]
}
