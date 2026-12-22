#!/usr/bin/env bats
# Exercise the guide screenshot run with a copied script and stand-ins.
# No Docker stack starts, no browser opens and no demo is built.
bats_require_minimum_version 1.5.0

setup() {
	repo="${BATS_TEST_TMPDIR}/repo"
	bin="${BATS_TEST_TMPDIR}/bin"
	mkdir -p "${repo}/s/guides" "${repo}/s/user-stories" "${repo}/s/utils" "${repo}/frontend" "${bin}"
	cp "${BATS_TEST_DIRNAME}/../guides/screenshots" "${repo}/s/guides/screenshots"
	cp "${BATS_TEST_DIRNAME}/../user-stories/throwaway-stack.sh" "${repo}/s/user-stories/throwaway-stack.sh"
	cp "${BATS_TEST_DIRNAME}/../utils/frontend-directory.sh" "${repo}/s/utils/frontend-directory.sh"

	# Each stand-in records what it was asked, with the settings the run
	# exported, and docker also says whether the data folder is there.
	cat >"${bin}/docker" <<'EOF'
#!/usr/bin/env bash
printf '%s project=%s data=%s\n' "$*" "${COMPOSE_PROJECT_NAME:-}" "${TURVA_DATA_DIR:-}" \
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
EOF
	cat >"${bin}/npx" <<'EOF'
#!/usr/bin/env bash
printf '%s base=%s cwd=%s\n' "$*" "${E2E_BASE_URL:-}" "$(basename "$PWD")" >>"${BATS_TEST_TMPDIR}/npx.log"
exit "${NPX_EXIT:-0}"
EOF
	chmod +x "${bin}/docker" "${bin}/python3" "${bin}/curl" "${bin}/npx"
	# The run's own folder goes beneath the test's, never /tmp.
	export PATH="${bin}:${PATH}" TMPDIR="${BATS_TEST_TMPDIR}"
}

@test "a run starts a guides project of its own" {
	run "${repo}/s/guides/screenshots"

	[ "$status" -eq 0 ]
	[[ "$(sed -n 1p "${BATS_TEST_TMPDIR}/docker.log")" == "compose up --detach --build --wait web frontend project=turva-guides-"* ]]
}

@test "a run photographs with the guides config, passing its arguments on" {
	run "${repo}/s/guides/screenshots" create-a-safety-file

	[ "$status" -eq 0 ]
	[ "$(cat "${BATS_TEST_TMPDIR}/npx.log")" = "playwright test --config playwright.guides.config.ts create-a-safety-file base=http://127.0.0.1:5191 cwd=frontend" ]
}

@test "a run needs no pdftoppm" {
	run "${repo}/s/guides/screenshots"

	[ "$status" -eq 0 ]
	[[ "$output" != *"pdftoppm"* ]]
}

@test "a failed run still takes its stack down and deletes its folder" {
	export NPX_EXIT=3

	run "${repo}/s/guides/screenshots"

	[ "$status" -eq 3 ]
	[[ "$(tail -n 1 "${BATS_TEST_TMPDIR}/docker.log")" == "compose down --volumes --remove-orphans "* ]]
	[ ! -e "$(cat "${BATS_TEST_TMPDIR}/data-dir")" ]
}
