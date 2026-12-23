#!/usr/bin/env bats
# Exercise s/emails/render-name with a copied script and a stand-in node.
# No browser opens and no image is drawn.
bats_require_minimum_version 1.5.0

setup() {
	repo="${BATS_TEST_TMPDIR}/repo"
	bin="${BATS_TEST_TMPDIR}/bin"
	font="${repo}/frontend/node_modules/@fontsource-variable/finlandica/files/finlandica-latin-wght-normal.woff2"
	mkdir -p "${repo}/s/emails" "${repo}/frontend/public/email" "${bin}"
	cp "${BATS_TEST_DIRNAME}/../emails/render-name" "${repo}/s/emails/render-name"

	# Records where it ran and what it was told to draw.
	cat >"${bin}/node" <<'EOF'
#!/usr/bin/env bash
printf 'cwd=%s out=%s font=%s args=%s\n' "$(basename "$PWD")" "${OUT:-}" "${FONT:-}" "$1 $2" \
	>>"${BATS_TEST_TMPDIR}/node.log"
EOF
	chmod +x "${bin}/node"
	export PATH="${bin}:${PATH}"
}

@test "refuses when Finlandica is not installed" {
	run "${repo}/s/emails/render-name"

	[ "$status" -eq 1 ]
	[[ "$output" == *"Finlandica is not installed"* ]]
	[ ! -f "${BATS_TEST_TMPDIR}/node.log" ]
}

@test "draws the name into the frontend's public email folder" {
	mkdir -p "$(dirname "${font}")"
	touch "${font}"

	run "${repo}/s/emails/render-name"

	[ "$status" -eq 0 ]
	[ "$(cat "${BATS_TEST_TMPDIR}/node.log")" = "cwd=frontend out=${repo}/frontend/public/email/turva-name.png font=${font} args=--input-type=module -e" ]
}
