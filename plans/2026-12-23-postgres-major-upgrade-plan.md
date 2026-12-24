# Postgres major upgrade plan

Dependabot moved the development database from `postgres:18.6` to `postgres:19.0` in `docker-compose.yml` (commit 3d467461, 7 December 2026), and it was merged as a tag change. Issue #297 records what that does to anyone who already had Turva running: PostgreSQL 19 finds PostgreSQL 18 data in the volume and refuses to start, `web` waits on it, and `./s/up` stops with `dependency failed to start: container turva-postgres-1 exited (1)`. Nothing is lost, but nothing says why or what to do, and the fix people find online is deleting the volume. That throws away the users, memberships, appointments and sessions, which `DEVELOPMENT.md` says cannot be rebuilt from the safety file repositories.

The outcome is one command, `./s/postgres/upgrade`, that brings a stack's data from an older major version to the one `docker-compose.yml` names and checks that every row came across. Only then does it offer to delete the old copy and the dump it made, each on its own question. `./s/up` points to it when it is the reason PostgreSQL will not start. Dependabot stops offering PostgreSQL major versions, so the next one is a deliberate change made with this command beside it. The K3s test instance is not affected: its chart was added on 10 December 2026 already at `postgres:19.0`, so it never held 18 data.

## Open questions

- [x] **Should the upgrade delete the old copy once the restore is checked, or keep it?** - Ask at the end of a good run, defaulting to no. Answered in `/g`, 23 December 2026.
- [x] **What happens to the dump file, which holds the dev accounts' password hashes?** - Ask at the end of a good run too, as a question of its own, defaulting to no. Answered in `/g`, 23 December 2026.
- [x] **If the person says no at the end, is there a way to delete them later?** - Yes: a run with `--remove-old` asks the same two questions again. Answered in `/g`, 23 December 2026.
- [x] **Which command do `DEVELOPMENT.md` and the `./s/up` message name?** - `./s/postgres/upgrade`, since neither `README.md` nor `DEVELOPMENT.md` mentions `just` and both talk in `./s/` scripts. The justfile gets a `postgres-upgrade` wrapper that the docs do not mention. Answered in `/g`, 23 December 2026.

## Phase 1: One command to upgrade the database

- [x] Add `s/postgres/upgrade`, following the shell rules: a `main()` behind a source guard and named arguments. It lives in a topic folder under `s/`, as `s/safety-files/` and `s/emails/` do. It works on the Compose project the current folder belongs to, so each worktree upgrades only its own stack. Its steps, each a small named function:
  - **Find the versions.** The target major comes from the `postgres` service's image in `docker compose config --format json`, such as `19` from `postgres:19.0`. The volume is the one Compose labels `com.docker.compose.volume=postgres_data` for this project. The data's majors come from listing `*/docker/PG_VERSION` in that volume, through a throwaway container of the target image started with `--entrypoint sh` and the volume mounted read only. That is the same glob the image's own entrypoint uses to find old data (`docker_setup_env` in `docker-entrypoint.sh`), so the two agree on what counts.
  - **Decide whether there is anything to do.** No data at all, or data only for the target major: say so and exit 0, so a second run does nothing. More than one older major, or data anywhere else in the volume, such as directly under `/var/lib/postgresql` from a pre-18 layout: stop before changing anything and say what was found. One older major: carry on.
  - **Ask first.** Print what will happen, in order, and ask "Carry on? [y/N]". `--yes` answers this question only, for the tests; it never answers the two at the end.
  - **Stop this stack** with `docker compose stop`, so `web` and `scanner-watch` hold no connections.
  - **Dump the old data.** Start a temporary container of `postgres:<old major>` on the volume, wait until it accepts connections, write `pg_dumpall` to `dump.sql` in a folder of its own for the run, `.turva-data/postgres-upgrade/<UTC timestamp>-postgres-<old major>/`, and stop it. The folder is git-ignored with the rest of `.turva-data/`, and outside the `safety-files` folder the containers mount. The dump holds the dev accounts' password hashes, so the run's folder and everything in it are made with a `077` umask. Built 23 December 2026 as a folder rather than one file, so the row counts and the restore's error log sit beside the dump, and deleting the dump deletes them too. The wait checks over TCP, against `127.0.0.1` inside the container: a first start runs a set-up server on the socket only and then restarts, so a socket check could pass too early.
  - **Count the rows.** In the same temporary container, before it stops, count the rows of every table in every database except the templates, with one query per database. Keep the list beside the dump.
  - **Set the old copy aside.** Rename `/var/lib/postgresql/<old major>/docker` to `/var/lib/postgresql/<old major>/kept-before-<target major>` in the volume. The entrypoint looks only at `*/docker`, so PostgreSQL 19 then starts on a fresh `19/docker` folder, in the same volume, and the old data stays.
  - **Restore.** `docker compose up -d --wait postgres`, then feed the dump to `psql -U postgres -d postgres` through `docker compose exec -T postgres`, keeping its errors in a log beside the dump. The one error a `pg_dumpall` restore always gives is `role "postgres" already exists`, since the new image creates that role; any other `ERROR` line fails the run.
  - **Check.** Count the rows again on 19 and compare with the list from 18. Any difference fails the run.
  - **Offer to tidy up, on success only.** Say what was upgraded, with the row counts matched. Then list the old copy with its size and ask "Delete the old PostgreSQL data listed above, kept in the volume? [y/N]", then list the run's dump folder and ask "Delete the dump listed above, which holds the dev accounts' password hashes? [y/N]", each on its own and each defaulting to no. Each reads one line from standard input, and an empty or closed input counts as no. **Irreversible**: a yes to both leaves no copy of the old data. Whatever is kept, say where it is and that `./s/postgres/upgrade --remove-old` deletes it later. Then say that `./s/up` starts the stack.
  - **On a failure after the rename**, say which step failed, then put the volume back as it was: stop `postgres`, remove the `19/docker` folder this run made and rename `kept-before-19` back to `18/docker`. Keep the dump. Never ask the two questions, and never delete the volume, the dump or the old copy, on a failure. Built 23 December 2026 with the putting back, where the plan said to change nothing else: a half-restored `19/docker` would let the next `./s/up` start on part of the data with nothing said, and a rerun would find only 19 data and say there is nothing to do. The `19/docker` folder holds only what this run restored from the dump, which is kept. It runs from the exit trap, so an interrupted run is put back too.
- [x] Add `--remove-old` to the same script, a separate run that never upgrades. It lists every `*/kept-before-*` folder in the volume and every dump in `.turva-data/postgres-upgrade/`, with their sizes, then asks the same two questions as the end of an upgrade, read the same way. With nothing to list, it says so and exits 0. **Irreversible**, as above.
- [x] Add a wrapper to `justfile`, beside `upgrade-team-files`: `postgres-upgrade *args`, calling `./s/postgres/upgrade {{args}}`, with `alias pgu := postgres-upgrade`, which nothing else uses. The docs do not mention it.
- [x] In `DEVELOPMENT.md`, replace the paragraph under "Database migrations" that says a major upgrade needs a dump and restore with a `### Upgrading PostgreSQL` section. It says why a major version cannot read the last one's data, then gives one way: pull, run `./s/postgres/upgrade`, then `./s/up`. It says the command offers to delete the old copy and the dump once every row has come across, and that `./s/postgres/upgrade --remove-old` deletes them later. It names the script only, not the `just` wrapper.
- [x] In `docker-compose.yml`, correct the comment above `image: postgres:19.0`: the path it gives is `/var/lib/postgresql/19/docker` now, and a major change is made with `./s/postgres/upgrade` beside it, as `DEVELOPMENT.md` says. In `helm/turva/templates/postgres.yaml`, add a short comment above its image: the tag is pinned, and a major change needs a dump and restore on the server, which `./s/postgres/upgrade` does not do because it works on Compose stacks only.
- [x] Add `s/tests/postgres-upgrade.bats`, with a `docker` stand-in on `PATH` that records its arguments and answers from variables, so no test reaches Docker:
  - data only for 19, and an empty volume: exit 0, "nothing to do", and no `stop`, `run` or `exec` asked for;
  - 18 data with `--yes`: the calls come in order (stop, the 18 container, the dump, the rename, `up postgres`, the restore, the count) and the dump is written to the folder above;
  - a different count after the restore: exit 1, the old data is put back, the dump is kept and no question is asked;
  - an `ERROR` in the restore log other than the `postgres` role: exit 1;
  - two older majors, and data straight under `/var/lib/postgresql`: exit 1 before any `stop`;
  - answering `n` to "Carry on?": exit 0 and nothing changed;
  - a good run answered `y` then `y` deletes the old copy and the dump; `n` then `n`, and a closed input, delete nothing; `y` then `n` deletes only the old copy;
  - `--yes` with a closed input deletes nothing at the end, and `--yes` answered `n` then `y` keeps the old copy, so `--yes` takes no answer of its own;
  - old and new data side by side, and an unknown argument: exit 1 and exit 2, before anything runs.
  - `--remove-old` answered `n` twice deletes nothing, and `y` twice deletes only the `kept-before-*` folders and the dumps;
  - `--remove-old` with nothing to list: exit 0 and no question asked.

  Break the script on purpose for each "nothing" case, such as deleting on a failure, and see the test go red. Done 23 December 2026, five ways: no putting back, stopping the stack with nothing to do, a closed input counted as yes, a row count difference ignored and two older majors allowed. Each turned its tests red.

- [x] Run a real upgrade on a throwaway project, never this worktree's own stack: with `COMPOSE_PROJECT_NAME=turva-pg297` and a free `TURVA_POSTGRES_PORT`, start `postgres` from an override file in a temporary folder setting `postgres:18.6`, create two tables with some rows through `psql`, stop it, then run `./s/postgres/upgrade --yes` with the normal file. Answer `n` to both questions at the end. Check that the counts match, that `19/docker` and `18/kept-before-19` are both in the volume, that the dump is on disk and that a second run says there is nothing to do. Then run `--remove-old`, answer `y` twice and check both are gone. Remove the throwaway project with `docker compose -p turva-pg297 down -v` afterwards. Record the result here. Run 23 December 2026, with a second database beside `postgres` and a table named `"Odd Name"`: PostgreSQL 19 first refused the 18 data, as in #297. The upgrade matched every count (`postgres public."Odd Name"|3`, `postgres public.hazards|120`, `second_db public.notes|2`), the only restore error was the `postgres` role, the dump was mode 600, and both questions read a closed input as no. A second run said there was nothing to do. Calling the putting back by hand on the upgraded volume left only `18/docker`, and a fresh upgrade then worked again. `--remove-old` answered `y` twice deleted the old copy and both dumps, and a further `--remove-old` said there was nothing to remove. Afterwards the database was on 19.0 with all 120 hazards rows.
- [x] Add `dumpall` to the words list in `cspell.config.json`, in alphabetical order, for `pg_dumpall` in this plan and `DEVELOPMENT.md`.
- [x] Run, from the repository root: `bats s/tests/postgres-upgrade.bats`, then `./s/lint` on the changed files through the pre-commit hooks a commit runs. Run 23 December 2026: 21 tests passed, and `pre-commit run --files` on the changed files passed, shellcheck, cspell, prettier and markdownlint included.
- [x] This phase is safe on `main` alone: nothing runs the script unless a person does, and a run that finds nothing to do changes nothing.

## Phase 2: Point to it, and stop it happening silently again

- [x] In `s/up`, when `docker compose up --detach --wait` fails, look at the last 40 lines of `docker compose logs --no-log-prefix postgres`. If they hold the entrypoint's `upgrading the Docker image without` line, print, to standard error:

  ```text
  PostgreSQL could not start: this stack's database holds data from an
  older PostgreSQL version than docker-compose.yml now names.
  Nothing has been lost. Run ./s/postgres/upgrade to bring it across,
  then ./s/up again. DEVELOPMENT.md, under "Upgrading PostgreSQL", says
  what it does.
  ```

  Then exit with Compose's own status. Any other failure prints only what Compose printed, as now. `s/up` only points to the upgrade and never runs it: it also runs detached and in CI, and changing a person's data should be a deliberate step. `just start-dev` calls `s/up`, so it gets the same message. Built 23 December 2026 with two changes. The search is for `upgrading the Docker image without` alone, because the entrypoint breaks its sentence across two lines there. And `explain_postgres_upgrade` in `s/up` looks at the logs only when `postgres` is not running, from `docker compose ps --all`, so an old line left in a container's log never explains a different failure. My reading.

- [x] Add "`./s/up` says so when that is why." to the opening paragraph of `DEVELOPMENT.md`'s "Upgrading PostgreSQL", after "will not start.". Phase 1 left it out, since it was not true until the step above.

- [x] In `.github/dependabot.yml`, the `docker-compose` block: add an `ignore` for `postgres` with `update-types: ["version-update:semver-major"]`, in the same form as the Django and Python ones. Rewrite the comment above it. It says now that majors "arrive as their own reviewable PR", which is how 19 was merged as a tag change. Say instead that a major is made by a person with `./s/postgres/upgrade`, that `ignore` stops only version updates, so security updates still arrive, and point to #297.
- [x] Add `s/tests/up-postgres-upgrade.bats`, copying `s/up` and its helpers into a temporary repository as `s/tests/frontend.bats` does, with a `docker` stand-in:
  - `up` fails and the logs hold the old data line: the message is printed and the exit status is not 0;
  - `up` fails with logs that do not hold it: the message is not printed (`run !` on a `grep`);
  - `up` succeeds: `logs` is never asked for;
  - Compose's own exit status comes back unchanged, and a running `postgres` is never blamed, whatever its log holds.

  Take the check out of `s/up` and see the first test go red. Done 23 December 2026: taking out the check turned "old data in the volume names the upgrade command" red, and taking out the running guard turned "a running postgres is never blamed" red.

- [x] Run, from the repository root: `bats s/tests/up-postgres-upgrade.bats s/tests/frontend.bats`, then the pre-commit hooks on the changed files, which check the YAML. Run 23 December 2026: 9 tests passed. On a throwaway project holding 18 data, `./s/up -d postgres` printed the message and exited 1; after `./s/postgres/upgrade --yes` it started and exited 0.

## Human walk through

On the plan's branch, in a spare worktree whose database you are happy to lose, with Docker running and that worktree's stack stopped. About 15 minutes. Step 1 deletes that worktree's database.

1. [x] Run `./s/down -v` in the spare worktree. Its stack stops and its database volume is gone.
2. [x] Save a small Compose file in a temporary folder that sets the `postgres` service's image to `postgres:18.6`, then run `docker compose -f docker-compose.yml -f <that file> up -d --wait`, then `./s/manage migrate` and `./s/seed-demo`. The stack runs on PostgreSQL 18 with the demo account.
3. [x] Sign in as the demo account and open **Settings**. Change your display name to something you will recognise, and save.
4. [x] Run `./s/down`, then `./s/up -d`. It fails, and the last thing printed is the "PostgreSQL could not start" message naming `./s/postgres/upgrade`.
5. [x] Run `./s/postgres/upgrade`. It lists the five things it will do and asks "Carry on?": answer `y`. It ends with "Upgraded from PostgreSQL 18 to 19. Every table's row count matches.", then shows the old data with its size and asks whether to delete it, then the dump. Answer `n` to both. It says each was kept.
6. [x] Run `./s/up -d` and sign in as the demo account again. You are signed in, the safety files list shows the demo file, and **Settings** shows the display name from step 3.
7. [x] Run `./s/postgres/upgrade` again. It says there is nothing to do and changes nothing.
8. [x] Run `./s/postgres/upgrade --remove-old`. It lists the old copy and the dump with their sizes. Answer `y` to both, then run it again: it says there is nothing to remove.

Claude ran all eight steps on 24 December 2026, at the author's request, on a throwaway Compose project with its own volume and data folder. It signed in and changed the name through the API rather than the page. Every step showed what it says above. The author asked for the boxes to be ticked on that run.

## Decisions

- **Dump and restore, not `pg_upgrade`.** `pg_upgrade` needs both versions' programs in one container, which the official images do not offer; the images that do are third party. A dev database is small enough that a dump takes seconds, and a dump is a file a person can read and keep.
- **The old data is read with `postgres:<old major>`, a floating tag.** Any minor release of a major reads that major's data, and the script only ever reads with it. Pinning an exact old tag would mean keeping a list of past versions in the script for a one-off read.
- **The old copy is renamed inside the volume, not moved out.** The entrypoint only looks for `*/docker`, so a rename is enough for PostgreSQL 19 to start, and it keeps the old data where the volume's permissions already suit it. Nothing is deleted unless a person says yes, after the row counts match.
- **Compose stacks only.** The test instance never held 18 data, and a server's database is upgraded by an administrator following `docs/docs/test-deployment.md`, with its own backups first. Writing a server upgrade now would be guessing at a production design ADR 0008 has not settled.
- **Dependabot ignores PostgreSQL majors rather than raising them for review.** Review was the guard last time and it did not hold: the pull request was one line and looked like any other bump. Security fixes still come through, as minor releases and security updates.

## Debrief

Built on `feature/postgres-major-upgrade`, units 1 and 2.

### Your call

- [x] **Departed from the plan: a failed upgrade puts the old data back.** - The plan said a failure after the rename should change nothing else. Instead, `roll_back` in `s/postgres/upgrade` stops `postgres`, removes the `19/docker` folder the run made and renames `18/kept-before-19` back to `18/docker`. Left alone, a half-restored `19/docker` would let the next `./s/up` start on part of the data with nothing said, and a rerun would find only 19 data and say there was nothing to do. The `19/docker` folder holds only what the run restored from the dump, and the dump is kept. (Unit 1.) Kept as built. Answered in `/g`, 24 December 2026.
- [x] **Departed from the plan: each run's dump is a folder, not one file.** - `.turva-data/postgres-upgrade/<UTC timestamp>-postgres-18/` holds `dump.sql`, the row counts from before and after, and the restore's error log. Deleting the dump deletes them all, so nothing is left behind. My reading. (Unit 1.) My call, technical. Settled in `/g`, 24 December 2026.
- [x] **`./s/up` names the upgrade only while `postgres` is not running.** - The plan said to look at the logs on any failure. A container's log keeps lines from earlier starts, so after an upgrade an old line could otherwise explain a different failure, such as `web` not starting. My reading. (Unit 2.) My call, technical: it only narrows when the message shows, and step 4 of the walk through showed it. Settled in `/g`, 24 December 2026.

### Open risks

- [x] **Tried for real on Linux with Docker Engine only.** - Docker Desktop on a Mac was not tried. The bats tests avoid GNU-only commands, so they should run on a Mac too. (Unit 1.) Kept as an open risk for the pull request. Answered in `/g`, 24 December 2026.

### Settled

- [x] **`test_failed_start_does_not_open_a_browser` now expects the three calls a failed start makes.** - In `app/config/tests/test_up.py`, it asserted a failed start made one `docker` call. `./s/up` now also reads `postgres`'s state and log, so the test lists all three exactly, and still checks that no browser opens and no second `up` attaches. (Unit 2.) Fixed in `/publish`, 24 December 2026.
- [x] **`./s/up` printed the message on real 18 data**, exited 1, and started cleanly after the upgrade. (Unit 2.) Settled, and the walk through on 24 December 2026 showed it.
- [x] **Dependabot ignores `postgres` major versions** in the `docker-compose` block; security updates still arrive. (Unit 2.) Settled, and the walk through on 24 December 2026 showed it.
- [x] **A real upgrade on a throwaway project matched every row count**, across two databases, and a second run found nothing to do. (Unit 1.) Settled, and the walk through on 24 December 2026 showed it.
- [x] **The putting back is real-tested**, on an upgraded volume and on one where nothing had moved. (Unit 1.) Settled, and the walk through on 24 December 2026 showed it.
- [x] **Review fix: the putting back is recorded before the rename**, so an interrupt straight after the rename is still put back. It only moves the old folder if it was moved. No test can time an interrupt. (Unit 1.) Settled, and the walk through on 24 December 2026 showed it.
- [x] **Review fix: the dump's permissions are checked with `find`**, not GNU `stat`, so `bats s/tests` runs on a Mac. Taking out the `077` umask turns "the dump is written to its own folder, readable only by its owner" red. (Unit 1.) Settled, and the walk through on 24 December 2026 showed it.
