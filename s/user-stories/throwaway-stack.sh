#!/usr/bin/env bash
# Starts a throwaway stack, photographs the real app on it with Playwright,
# then takes the stack down. Sourced by s/user-stories/screenshots and
# s/guides/screenshots, so both build the stack the same way.
#
# Usage: source s/user-stories/throwaway-stack.sh, then
#   photograph_on_throwaway_stack <name> <playwright config> [playwright arguments]
#
# The stack is a separate Compose project with free ports, a fresh database
# and a fresh safety file folder, all taken down at the end, on failure
# too. The dev stack and its safety files are never touched. Every name in
# a picture is made up.
#
# The demo safety file is built into the throwaway folder and adopted by its
# demo account, and the demo organisation is provisioned with that account as
# its administrator, for the pictures that start from them.

# The demo account's password on the throwaway stack, set here rather than
# read from app/.env, so the stories that sign in as it always know it. It
# opens nothing once the stack is gone.
readonly DEMO_PASSWORD="turva-demo-local"

# The made-up organisation and CSO of demo/riverbank-bp-at-home.yaml.
readonly DEMO_ORGANISATION="Riverbank Health Federation"
readonly DEMO_CSO_EMAIL="a.patel@riverbank.example.nhs.uk"

# The Python to run the demo build and the port picker with.
python_command() {
	if [ -x .venv/bin/python ]; then
		echo .venv/bin/python
	else
		echo python3
	fi
}

# Four free ports on this machine, on one line.
free_ports() {
	local python="$1"

	"${python}" - <<'EOF'
import socket

sockets = [socket.socket() for _ in range(4)]
for each in sockets:
    each.bind(("127.0.0.1", 0))
print(*(each.getsockname()[1] for each in sockets))
for each in sockets:
    each.close()
EOF
}

# Stops with a message naming *package* when *tool* is missing. A run
# checks its tools before the stack starts, so a missing one fails in a
# second, not after minutes of building.
require_tool() {
	local tool="$1"
	local package="$2"

	if ! command -v "${tool}" >/dev/null 2>&1; then
		echo "${tool} is not installed. Install ${package} and run this again." >&2
		return 1
	fi
}

# Vite answers some seconds after its container starts, and the compose
# file gives it no health check to wait on.
wait_for() {
	local url="$1"
	local tries

	for tries in $(seq 1 60); do
		if curl --silent --fail --output /dev/null "${url}"; then
			return 0
		fi
		sleep 1
	done

	echo "The throwaway stack's frontend did not answer at ${url} after ${tries} tries." >&2
	return 1
}

# Takes the throwaway stack down with its volumes, and deletes its folder.
take_down() {
	(cd "${root_dir}" && docker compose down --volumes --remove-orphans >/dev/null 2>&1) || true
	rm -rf "${data_dir}"
}

# Starts the throwaway stack as the Compose project *name*-<pid>, then runs
# Playwright with *config* in frontend/, passing the rest of the arguments
# on. Run from the repository root. The stack comes down when the shell
# exits, whatever happened.
photograph_on_throwaway_stack() {
	local name="$1"
	local config="$2"
	local python
	local ports
	local web_port
	local frontend_port
	local postgres_port
	local http_port
	local base_url

	shift 2

	# Global, as data_dir below is, for the trap.
	root_dir="$(pwd)"

	# SC1091: the pre-commit hook checks only the files that changed, so it
	# cannot follow this one unless it changed too, as s/up's cannot.
	# shellcheck source=s/utils/frontend-directory.sh disable=SC1091
	source s/utils/frontend-directory.sh
	prepare_frontend_directory

	python="$(python_command)"
	ports="$(free_ports "${python}")"
	read -r web_port frontend_port postgres_port http_port <<<"${ports}"

	# Created here, as the caller, so Docker cannot create it as root and
	# leave it unwritable by the container's uid 1000. Global, so the trap
	# can still find it once this function has returned.
	data_dir="$(mktemp -d -t "${name}.XXXXXX")"
	mkdir -p "${data_dir}/safety-files"
	trap take_down EXIT

	export COMPOSE_PROJECT_NAME="${name}-$$"
	export TURVA_DATA_DIR="${data_dir}"
	export TURVA_WEB_PORT="${web_port}"
	export TURVA_FRONTEND_PORT="${frontend_port}"
	export TURVA_POSTGRES_PORT="${postgres_port}"
	export TURVA_HTTP_PORT="${http_port}"

	echo "==> Starting a throwaway stack, ${COMPOSE_PROJECT_NAME}"
	docker compose up --detach --build --wait web frontend

	echo "==> Migrating its database"
	docker compose exec -T web python manage.py migrate --noinput >/dev/null

	echo "==> Building the demo safety file and its account"
	"${python}" demo/build.py "${data_dir}/safety-files/demo-bp-at-home" >/dev/null
	docker compose exec -T web python manage.py seed_demo --password "${DEMO_PASSWORD}" >/dev/null

	# Turva has no page to create an organisation; an operator runs this.
	# The colleague story starts from it, with the demo CSO as its first
	# administrator and nobody yet appointed as a CSO.
	echo "==> Provisioning the demo organisation"
	docker compose exec -T web python manage.py provision_organisation \
		--name "${DEMO_ORGANISATION}" --administrator "${DEMO_CSO_EMAIL}" >/dev/null

	base_url="http://127.0.0.1:${frontend_port}"
	wait_for "${base_url}/"

	echo "==> Taking the screenshots, from ${base_url}"
	cd frontend || return 1
	E2E_BASE_URL="${base_url}" USER_STORY_DEMO_PASSWORD="${DEMO_PASSWORD}" \
		npx playwright test --config "${config}" "$@"
}
