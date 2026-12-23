# Turva development notes

<!-- cspell:ignore joshwooding -->

## Running the development environment

### Initial setup

1. Clone the repo
2. Make the convenience scripts executable, if your checkout has not preserved the mode bits:
   `chmod +x ./s/*`
3. Copy the environment template and edit as needed:
   `cp app/.env.example app/.env`
4. Run the migrations:
   `./s/manage migrate`
5. Start the dockerised development environment:
   `./s/up`
6. Create an account by going to <http://localhost:5173/register>
7. Confirm your account: run `./s/mail --open` and follow the confirmation link in the email it shows

### Starting it again later

After that, `./s/up` starts the stack. Run `./s/manage migrate` again when new migrations arrive.

### Other details

The application is served through Caddy at <http://localhost>, and directly by Django at <http://localhost:8000>. `./s/up` opens it for you.

`./s/up` opens <http://localhost:5173>, the React interface served by Vite.

Three things are running:

| URL                     | What                                                                |
| ----------------------- | ------------------------------------------------------------------- |
| <http://localhost:5173> | React + Mantine, with Vite proxying `/api` to Django                |
| <http://localhost:8000> | Django: the API, the admin, and the interim server-rendered screens |
| <https://localhost>     | Caddy, using a certificate from its own internal CA                 |

The interface is React and Mantine over a Django REST Framework API ([ADR 0003](specifications/adr/0003-react-frontend-over-drf.md)). Until React covers every screen, Django keeps rendering the templates in `app/templates/`. They are interim, not an alternative interface to maintain in parallel - they come out when React replaces them, screen by screen, so there is never a window with no working interface.

Vite proxies `/api` rather than calling Django cross-origin, so the browser sees one origin and the session and CSRF cookies behave in development exactly as they will in deployment. Developing against a cross-origin setup would mean cookie behaviour that only ever gets exercised on a laptop.

## Working on the frontend

```bash
./s/frontend              # the whole gate CI runs: types, lint, format, tests, build
./s/frontend typecheck    # or one step at a time
./s/frontend test
```

The dev server runs in Docker as part of `./s/up`, so `./s/frontend` is for the checks rather than for serving. It needs Node 26 or newer on the host; without it, use the container.

**Every unsafe request must carry `X-CSRFToken`.** `src/api/client.ts` does this for you by reading the `csrftoken` cookie at call time - do not bypass it with a bare `fetch`. The frontend removed in October had no CSRF handling at all, because it talked to a FastAPI backend that did not require one, so this is a real trap rather than a theoretical one. It will not fail until the first POST.

## Services

| Service    | Purpose                                                    | Port        |
| ---------- | ---------------------------------------------------------- | ----------- |
| `web`      | Django: pages, forms, and Git operations on safety files   | 8000        |
| `postgres` | Index and operational state (users, sessions, permissions) | 5433 → 5432 |
| `caddy`    | Reverse proxy, passes the whole URL space to the API       | 80, 443     |

### Running a second stack from another worktree

Each git worktree can run its own stack alongside your main checkout. Compose isolates containers, networks and named volumes by project name, which defaults to the folder basename. Give each stack a unique `COMPOSE_PROJECT_NAME`, especially when two checkout folders have the same basename, and choose unused published ports:

```bash
export COMPOSE_PROJECT_NAME=turva-second
export TURVA_WEB_PORT=8010
export TURVA_FRONTEND_PORT=5183
export TURVA_POSTGRES_PORT=5443
export TURVA_HTTP_PORT=8081
export TURVA_HTTPS_PORT=8444
./s/up -d
./s/test
./s/down
```

Keep these variables set for every command targeting this stack, including tests and shutdown, or put them in the worktree's gitignored root `.env` (Compose interpolation, distinct from `app/.env`). The launcher asks the running Compose project for its published port, so it also honours `.env` values and Compose overrides. It opens React by default, or Django for `./s/up web`. `TURVA_URL` explicitly overrides the browser destination; an unavailable port never falls back to another stack.

Set `SITE_BASE_URL=http://localhost:5183` in that worktree's `app/.env` so verification and password-reset emails return to this stack. `FRONTEND_BASE_URL` defaults to `SITE_BASE_URL`; update it too if explicitly set. The unique project keeps its own database volume, and each worktree keeps its own `.turva-data/` bind mount. Do not point either at the other worktree's data. Browser cookies are shared between ports on the same hostname, so use separate browser profiles when signing into different stacks at once.

## Where the safety files live

Each Clinical Safety Management File is a Git repository under
`.turva-data/safety-files/`, one directory per safety file, named for the system.
The directory is bind-mounted into the container, so the repositories are
visible on the host and ordinary Git works on them:

```bash
ls .turva-data/safety-files/
git -C .turva-data/safety-files/<slug> log --format='%h %an %s'
git -C .turva-data/safety-files/<slug> show HEAD
```

That is the point of keeping evidence in Git rather than a database: the audit
trail is inspectable with tools everyone already has, and does not depend on
Turva being running.

`.turva-data/` is gitignored - these are generated repositories and must never
be nested inside this one. `./s/up` creates the directory before starting, so
Docker cannot create it as root and leave it unwritable by the container user.

**These repositories are the system of record for safety evidence.** The safety-file database index can be rebuilt from them:

```bash
./s/manage reindex_safety_files --dry-run
./s/manage reindex_safety_files --owner you@example.nhs.uk
```

Back up the repositories and PostgreSQL. Users, membership, appointments, sessions and invitation history are operational database state and cannot be reconstructed from evidence repositories. Rebuilding the index must not recreate live permissions from historical team records. See [ADR 0006](specifications/adr/0006-named-file-teams-and-live-appointments.md).

## Tests

```bash
./s/test                      # both suites
./s/test safety_file          # storage layer only, runs on the host
./s/test -k login             # container suite, filtered
```

The container suite requires the stack to be running; the `safety_file` suite does not. pytest-django creates and destroys a separate test database named by `DB_TEST_DATABASE`, so your development data is untouched.

Tests run against PostgreSQL, not SQLite. That is deliberate: the previous implementation tested on SQLite, which is how a PostgreSQL connection regression reached `main` with every test passing.

## Dependencies

Declarations live in `app/requirements.in`, `app/requirements.dev.in` and `docs/requirements.in`. The matching `.txt` files are fully pinned locks and are generated - do not hand-edit them.

```bash
./s/lock      # regenerate all three locks
```

Commit the `.in` change and the regenerated `.txt` together, and review the resolved dependency diff.

The frontend temporarily overrides two development-only transitive dependencies, reviewed on 5 December 2026:

- `minimatch` 11.0.10 retains the fix for [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) and fixes the later [quadratic compilation](https://github.com/advisories/GHSA-cf2h-pxjq-68xw) and [literal escaping](https://github.com/advisories/GHSA-c859-jr93-m5j4) advisories. The locked ESLint 10.14.0 and TypeScript ESLint 8.72.2 still require vulnerable 10.x versions, so this deliberately crosses their declared major-version range. Newer upstream releases accept 11.x; remove the override when a separately reviewed linter update allows every resolved copy to meet the patched baseline.
- Storybook's `@joshwooding/vite-plugin-react-docgen-typescript` is overridden from its declared 0.7.x range to 0.9.1. That upstream release replaces `glob` with `tinyglobby`, removing the vulnerable dependency rather than forcing a new glob major through the old plugin. It retains the legacy parser default and supports our TypeScript 6 and Node.js versions; no native TypeScript backend is enabled. Remove this override when the adopted Storybook release accepts the patched plugin.

Both overrides use the existing npm registry and remain development dependencies, not browser runtime dependencies. The full frontend and browser gates validate our usage, not every possible glob pattern. `frontend/tests/dependency-security.test.mjs` guards every nested glob/minimatch lock entry against the reviewed security baselines and exercises Storybook's actual TypeScript-docgen preset through Vite, including literal brace paths, required props and excluded files. The latter path need not run in an ordinary Storybook build, so it is tested explicitly.

## Database migrations

```bash
./s/manage makemigrations accounts
./s/manage migrate
```

Migrations are **not** applied automatically on startup. Run `./s/manage migrate` after first starting the stack and after pulling a change that adds one.

### Upgrading PostgreSQL

PostgreSQL is pinned to an exact minor version in `docker-compose.yml`. A new major version cannot read the last one's data, so when the pin moves to one, such as from 18 to 19, an existing stack's database will not start. `./s/up` says so when that is why. Bring the data across, then start the stack:

```bash
./s/postgres/upgrade
./s/up
```

It stops the stack, dumps the old data and counts every table's rows. It then starts the new version on a fresh folder in the same volume, restores the dump and counts the rows again. If any count differs, or the restore reports an error, it puts the old data back as it was and stops. The dump goes in `.turva-data/postgres-upgrade/`, readable only by you, because it holds the dev accounts' password hashes. The old data stays in the volume, set aside.

Once every row has come across, it asks whether to delete the old data, then the dump. Both answers default to no. To delete them later, once the stack works, run `./s/postgres/upgrade --remove-old`, which asks the same two questions.

A brand-new stack, or one already on the new version, needs nothing: the command says there is nothing to do.

## Documentation

```bash
./s/docs      # Zensical with hot reload at http://localhost:8001
```

## Before committing

```bash
./s/lint
./s/test
```

CI runs the same checks. See [AGENTS.md](AGENTS.md) for the project invariants.

## Optional locked lint environment

If you use uv, run `UV_PROJECT_ENVIRONMENT=.private/lint-venv uv sync --locked` from the repository root, then `PATH="$PWD/.private/lint-venv/bin:$PATH" ./s/lint`. An existing `.venv/bin/pre-commit` takes precedence. This environment contains pre-commit, not the host or application test dependencies. Keep it separate from `.venv`: a plain `uv sync` can remove packages the lock does not list.
