#!/usr/bin/env bats
# Test installing the test host's chart and deploy script from main.
# No command in this suite reaches SSH, Kubernetes or the network: the server
# paths sit under a scratch folder, and k3s, chown, git and ssh are stand-ins.

bats_require_minimum_version 1.5.0

setup() {
	root="$(cd "${BATS_TEST_DIRNAME}/../.." && pwd)"
	sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
	staging="${BATS_TEST_TMPDIR}/staging"
	prefix="${BATS_TEST_TMPDIR}/server"

	# main, as install-test-host stages it.
	mkdir -p "${staging}/helm" "${staging}/s"
	cp -r "${root}/helm/turva" "${staging}/helm/turva"
	cp -r "${root}/s/deployment" "${staging}/s/deployment"

	# The server before this install: the hand-installed files match main, and
	# the chart and deploy script are an older version without the scanner.
	mkdir -p "${prefix}/opt/turva-test" "${prefix}/root" "${prefix}/run/lock" \
		"${prefix}/usr/local/sbin" "${prefix}/etc/ssh/sshd_config.d" "${prefix}/etc/apparmor.d"
	cp "${root}/s/deployment/receive-test" "${prefix}/usr/local/sbin/turva-test-receive"
	cp "${root}/s/deployment/sshd-test.conf" "${prefix}/etc/ssh/sshd_config.d/90-turva-test.conf"
	cp "${root}/s/deployment/containerd-apparmor-profile" "${prefix}/etc/apparmor.d/cri-containerd.apparmor.d"
	cp -r "${root}/helm/turva" "${prefix}/opt/turva-test/chart"
	rm "${prefix}/opt/turva-test/chart/templates/clamav.yaml"
	echo 'old deploy script' >"${prefix}/opt/turva-test/deploy"

	export ROOT="${root}" SHA="${sha}" STAGING="${staging}" PREFIX="${prefix}"
	export SECRET_KEYS='DB_PASSWORD POSTGRES_PASSWORD SCANNER_ALERT_EMAILS SECRET_KEY SMTP_FROM_ADDRESS SMTP_HOST SMTP_PASSWORD SMTP_USER'
	export K3S_LOG="${BATS_TEST_TMPDIR}/k3s.log"

	runner="${BATS_TEST_TMPDIR}/install"
	cat >"${runner}" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=/dev/null
source "${ROOT}/s/deployment/install-test-files"
chown() { :; }
k3s() {
	echo "k3s $*" >>"${K3S_LOG}"
	# shellcheck disable=SC2086
	printf '%s\n' ${SECRET_KEYS}
}
install_test_files "${STAGING}" "${SHA}" "${PREFIX}"
EOF
}

@test "a yes installs the chart and deploy script and keeps backups" {
	run bash "${runner}" <<<y

	[ "$status" -eq 0 ]
	[[ "$output" == *"Installed from main at aaaaaaaa"* ]]
	diff -r "${root}/helm/turva" "${prefix}/opt/turva-test/chart"
	cmp "${root}/s/deployment/apply-test" "${prefix}/opt/turva-test/deploy"
	[ -x "${prefix}/opt/turva-test/deploy" ]
	[ ! -e "${prefix}/opt/turva-test/chart/templates/clamav.yaml.new" ]
	[ "$(cat "${prefix}"/root/deploy-backup-*)" = 'old deploy script' ]
	[ ! -e "$(echo "${prefix}"/root/chart-backup-*)/templates/clamav.yaml" ]
	[ -e "$(echo "${prefix}"/root/chart-backup-*)/templates/web.yaml" ]
}

@test "anything but a yes changes nothing" {
	for answer in n '' yes; do
		run bash "${runner}" <<<"${answer}"

		[ "$status" -eq 0 ]
		[[ "$output" == *"Nothing was changed."* ]]
		[ ! -e "${prefix}/opt/turva-test/chart/templates/clamav.yaml" ]
		[ "$(cat "${prefix}/opt/turva-test/deploy")" = 'old deploy script' ]
		run ! compgen -G "${prefix}/root/*-backup-*"
	done
}

@test "no answer at all changes nothing" {
	run bash "${runner}" </dev/null

	[ "$status" -eq 0 ]
	[[ "$output" == *"Nothing was changed."* ]]
	[ "$(cat "${prefix}/opt/turva-test/deploy")" = 'old deploy script' ]
}

@test "the differences are shown before the question" {
	run bash "${runner}" <<<n

	[ "$status" -eq 0 ]
	[[ "$output" == *"Changes to the chart"*"clamav.yaml"*"Changes to the deploy script"*"old deploy script"* ]]
}

@test "a changed hand-installed file stops it before anything is shown or changed" {
	for file in usr/local/sbin/turva-test-receive etc/ssh/sshd_config.d/90-turva-test.conf etc/apparmor.d/cri-containerd.apparmor.d; do
		cp "${prefix}/${file}" "${BATS_TEST_TMPDIR}/kept"
		echo 'an extra line' >>"${prefix}/${file}"

		run bash "${runner}" <<<y

		[ "$status" -eq 1 ]
		[[ "$output" == *"${file} differs from main"* ]]
		[[ "$output" == *"Install these by hand first"* ]]
		[[ "$output" != *"Changes to the chart"* ]]
		[ "$(cat "${prefix}/opt/turva-test/deploy")" = 'old deploy script' ]
		cp "${BATS_TEST_TMPDIR}/kept" "${prefix}/${file}"
	done
}

@test "a changed comment alone in a hand-installed file does not stop it" {
	sed -i '/^# /d' "${prefix}/etc/apparmor.d/cri-containerd.apparmor.d"

	run bash "${runner}" <<<y

	[ "$status" -eq 0 ]
	[[ "$output" == *"Installed from main"* ]]
}

@test "a changed AppArmor include still stops it" {
	sed -i 's/^#include/#include <abstractions\/base>\n#include/' "${prefix}/etc/apparmor.d/cri-containerd.apparmor.d"
	grep -q '^#include' "${root}/s/deployment/containerd-apparmor-profile"

	run bash "${runner}" <<<y

	[ "$status" -eq 1 ]
	[[ "$output" == *"Install these by hand first"* ]]
}

@test "a running deployment stops it" {
	run flock "${prefix}/run/lock/turva-test-deploy.lock" bash "${runner}" <<<y

	[ "$status" -eq 1 ]
	[[ "$output" == *"A test deployment is running"* ]]
	[ "$(cat "${prefix}/opt/turva-test/deploy")" = 'old deploy script' ]
}

@test "a Secret without a key the chart reads is named after installing" {
	export SECRET_KEYS='DB_PASSWORD POSTGRES_PASSWORD SECRET_KEY SMTP_FROM_ADDRESS SMTP_HOST SMTP_PASSWORD SMTP_USER'

	run bash "${runner}" <<<y

	[ "$status" -eq 1 ]
	[[ "$output" == *"Installed from main"* ]]
	[[ "$output" == *"The turva-runtime Secret lacks SCANNER_ALERT_EMAILS."* ]]
	[ -e "${prefix}/opt/turva-test/chart/templates/clamav.yaml" ]
	grep -q 'get secret turva-runtime' "${K3S_LOG}"
}

@test "an installed copy that already matches asks nothing and checks the Secret" {
	rm -r "${prefix}/opt/turva-test/chart"
	cp -r "${root}/helm/turva" "${prefix}/opt/turva-test/chart"
	cp "${root}/s/deployment/apply-test" "${prefix}/opt/turva-test/deploy"

	run bash "${runner}" </dev/null

	[ "$status" -eq 0 ]
	[[ "$output" == *"already match main at aaaaaaaa"* ]]
	[[ "$output" == *"has every key the chart reads"* ]]
	run ! compgen -G "${prefix}/root/*-backup-*"
}

@test "the server script refuses a bad commit, a missing copy or the wrong arguments" {
	export SHA='main; whoami'

	run bash "${runner}" <<<y

	[ "$status" -eq 2 ]
	[[ "$output" == *"Usage: install-test-files"* ]]

	export SHA="${sha}" STAGING="${BATS_TEST_TMPDIR}/nowhere"

	run bash "${runner}" <<<y

	[ "$status" -eq 2 ]

	run bash "${root}/s/deployment/install-test-files" only-one

	[ "$status" -eq 2 ]
}

@test "install-test-host stages main then runs the installer from that copy" {
	local bin="${BATS_TEST_TMPDIR}/bin"
	local real_git
	local head

	real_git="$(command -v git)"
	head="$(git -C "${root}" rev-parse HEAD)"
	mkdir -p "${bin}"
	export SSH_LOG="${BATS_TEST_TMPDIR}/ssh.log"
	cat >"${bin}/git" <<EOF
#!/usr/bin/env bash
# Fetch nothing, and read origin/main as this checkout's HEAD.
if [ "\$1" = fetch ]; then exit 0; fi
args=()
for arg in "\$@"; do args+=("\${arg/origin\/main/HEAD}"); done
exec "${real_git}" "\${args[@]}"
EOF
	cat >"${bin}/ssh" <<'EOF'
#!/usr/bin/env bash
echo "ssh $*" >>"${SSH_LOG}"
if [ "$1" != -t ]; then cat >"${BATS_TEST_TMPDIR}/staged.tar"; fi
EOF
	chmod +x "${bin}/git" "${bin}/ssh"

	run env PATH="${bin}:${PATH}" bash "${root}/s/deployment/install-test-host"

	[ "$status" -eq 0 ]
	[ "$(wc -l <"${SSH_LOG}")" -eq 2 ]
	[[ "$(sed -n 1p "${SSH_LOG}")" == "ssh root@test.turva.org umask 077 && rm -rf /root/turva-host-files && mkdir -p /root/turva-host-files/${head} && tar -x --no-same-owner -C /root/turva-host-files/${head}" ]]
	[[ "$(sed -n 2p "${SSH_LOG}")" == "ssh -t root@test.turva.org bash /root/turva-host-files/${head}/s/deployment/install-test-files /root/turva-host-files/${head} ${head}" ]]
	tar -tf "${BATS_TEST_TMPDIR}/staged.tar" | grep -qx 'helm/turva/Chart.yaml'
	tar -tf "${BATS_TEST_TMPDIR}/staged.tar" | grep -qx 's/deployment/apply-test'
	run ! tar -tf "${BATS_TEST_TMPDIR}/staged.tar" app
}

@test "a chart that names no Secret keys fails the Secret check instead of passing it" {
	sed -i '/^ *key: [A-Z]/d' "${staging}"/helm/turva/templates/*

	run bash "${runner}" <<<y

	[ "$status" -eq 1 ]
	[[ "$output" == *"Found no Secret keys in the chart"* ]]
	[[ "$output" != *"The turva-runtime Secret has every key"* ]]
}
