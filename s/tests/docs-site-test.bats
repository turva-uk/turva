#!/usr/bin/env bats
# Exercise the docs site test runner with a copied script and stand-ins.
# Nothing is built and no test suite runs.
bats_require_minimum_version 1.5.0

setup() {
	local command

	repo="${BATS_TEST_TMPDIR}/repo"
	bin="${BATS_TEST_TMPDIR}/bin"
	mkdir -p "${repo}/s/docs-site" "${repo}/docs" "${bin}"
	cp "${BATS_TEST_DIRNAME}/../docs-site/test" "${repo}/s/docs-site/test"

	for command in zensical python3 node; do
		cat >"${bin}/${command}" <<EOF
#!/usr/bin/env bash
printf '%s %s in %s\n' "${command}" "\$*" "\$(basename "\$PWD")" >>"${BATS_TEST_TMPDIR}/calls.log"
[ "\${FAIL:-}" != "${command}" ]
EOF
		chmod +x "${bin}/${command}"
	done
	export PATH="${bin}:${PATH}"
}

@test "it builds the site, then runs the Python and Node tests, in docs/" {
	run "${repo}/s/docs-site/test"

	[ "$status" -eq 0 ]
	[ "$(sed -n 1p "${BATS_TEST_TMPDIR}/calls.log")" = "zensical build --clean --strict in docs" ]
	[ "$(sed -n 2p "${BATS_TEST_TMPDIR}/calls.log")" = "python3 -m unittest discover -s tests -v in docs" ]
	[ "$(sed -n 3p "${BATS_TEST_TMPDIR}/calls.log")" = "node --test tests/site.test.mjs in docs" ]
}

@test "a failed build stops the run before any test" {
	FAIL=zensical run "${repo}/s/docs-site/test"

	[ "$status" -ne 0 ]
	[ "$(cat "${BATS_TEST_TMPDIR}/calls.log")" = "zensical build --clean --strict in docs" ]
}

@test "failed Python tests stop the run before the Node tests" {
	FAIL=python3 run "${repo}/s/docs-site/test"

	[ "$status" -ne 0 ]
	[ "$(wc -l <"${BATS_TEST_TMPDIR}/calls.log")" -eq 2 ]
	run ! grep -q '^node' "${BATS_TEST_TMPDIR}/calls.log"
}

@test "failed Node tests fail the run" {
	FAIL=node run "${repo}/s/docs-site/test"

	[ "$status" -ne 0 ]
	[ "$(wc -l <"${BATS_TEST_TMPDIR}/calls.log")" -eq 3 ]
}

@test "the project's .venv Zensical and Python are used when they are there" {
	local command

	mkdir -p "${repo}/.venv/bin"
	for command in zensical python; do
		cat >"${repo}/.venv/bin/${command}" <<EOF
#!/usr/bin/env bash
printf 'venv-%s %s\n' "${command}" "\$*" >>"${BATS_TEST_TMPDIR}/calls.log"
EOF
		chmod +x "${repo}/.venv/bin/${command}"
	done

	run "${repo}/s/docs-site/test"

	[ "$status" -eq 0 ]
	[ "$(sed -n 1p "${BATS_TEST_TMPDIR}/calls.log")" = "venv-zensical build --clean --strict" ]
	[ "$(sed -n 2p "${BATS_TEST_TMPDIR}/calls.log")" = "venv-python -m unittest discover -s tests -v" ]
}
