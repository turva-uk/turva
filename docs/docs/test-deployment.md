# Test deployment

<!-- cspell:ignore Bitwarden kubeconfig KUBECONFIG crds passwordless writable AppArmor ptrace seccomp -->

`https://test.turva.org` is the Hetzner development/test instance. Use fictional safety evidence only. It is not the MBPCC production deployment, a backup service or a clinically accepted release.

## Deploy a branch or PR

After this workflow and its Terraform environment configuration have reached `main`, open [Deploy test instance](https://github.com/turva-uk/turva/actions/workflows/deploy-test.yml), select **Run workflow**, leave the workflow branch as **main**, and enter exactly one of:

- **branch**: a branch name in `turva-uk/turva`, such as `main` or `fix/example`.
- **pr**: an open PR number whose source branch is in this repository.

The workflow resolves that choice once to its exact commit, builds it without deployment secrets, and sends the images to the server. `main` also deploys on its own once CI passes on a push to it, as below. Nothing else deploys on push or PR events. Fork PRs, tags and a workflow launched from a branch other than `main` are refused or skipped. Choosing source is an explicit trust decision: deployed application code receives the test application's credentials and can read its test evidence. Same-repository source is not automatically safe.

The run summary records the selected and deployed commit. Pod annotations record `turva.org/source-commit`. Older source can use the release frontend Dockerfile from the workflow's trusted control checkout; the backend still needs a compatible `app/Dockerfile`. This is not a promise of compatibility with every historical branch or database schema.

### `main` deploys on its own

When CI passes on a push to `main`, the workflow starts by itself, as "Deploy test - main (automatic)". It deploys the commit only while `main` still points at it, so when merges land close together, the earlier runs end early and only the newest deploys. Each merge causes a short outage while the server migrates. A refused or failed automatic deploy fails its run, and GitHub emails the person whose merge started it, if their notification settings send it.

Automatic and hand deploys share one queue, and GitHub keeps only the newest waiting run in it. So a hand deploy waiting behind a running deploy is cancelled if an automatic run arrives after it. Run it again once the queue is clear.

### A branch or PR deployed by hand pauses automatic deploys

Deploying any branch other than `main`, or a PR, pauses automatic deploys of `main`, so the next merge does not replace it while someone is testing it. The run summary says so. An automatic deploy that finds the pause stops before uploading anything, and its run passes with a note saying deploys are paused. The pause has no time limit. To end it, run **Deploy test instance** by hand with the branch `main`. The server keeps the pause in `/var/lib/turva-test/paused`, readable by root only, holding the commit that set it. It is written before anything stops, so a branch deploy that fails still pauses automatic deploys: its migrations may have moved the database ahead of `main`.

## What an upgrade does

The root-owned receiver accepts only `deploy <40-character commit> <archive SHA-256> <controls SHA-256> <automatic|main|other>` and a bounded image archive on standard input. The controls hash is a fingerprint of `main`'s `helm/turva/` and `s/deployment/apply-test`, which the workflow works out with `apply-test controls-hash` from its own checkout of `main`. The last word says how the deployment started: automatically, `main` by hand, or another branch or PR by hand. The key cannot open a shell, forward ports, change the chart or pass arbitrary Helm options. The private Kubernetes API stays behind SSH. Containerd imports only image-name prefixes for the requested Turva commit; it does not install uploaded charts or extract the upload into the host filesystem.

Before anything stops, the server refuses a deployment, and the running site stays up, when:

1. **Automatic deploys are paused** and this one is automatic. The receiver exits with status 3 before reading the upload, and the workflow treats that as a pass.
2. **The installed chart or deploy script differs from `main`.** The message says "an administrator must run just test-host-install". Run it as below, then deploy again.
3. **The `turva-runtime` Secret lacks a key the chart reads.** The message names the key. Add it as below, then deploy again.

Only once all three pass does a deployment of another branch or PR record the pause, or a deployment of `main` by hand end it.

The server serialises deployments, stops the frontend and application, and waits for the old application pods to disappear. It then:

1. Applies the trusted chart with serving disabled, and waits for PostgreSQL and the malware scanner.
2. Runs a blocking migration Job with no automatic retry.
3. Starts one application replica and the built React frontend after the Job succeeds.

Expect a short outage. A failed migration leaves serving disabled. Helm rollback cannot reverse database migrations; do not use it as a recovery shortcut. A prior pending or running migration blocks a new deployment. Do not force-delete an old writer, reset a dirty evidence repository or reattach its storage to get a deployment green.

## Server administration

Administration uses the separately managed Bitwarden SSH identity. Do not export that private key for CI. On the host, the kubeconfig is root-only at `/etc/rancher/k3s/k3s.yaml`; set `KUBECONFIG` to that path for Helm.

The single node runs K3s `v1.37.3+k3s1`, Helm `v4.3.3`, Traefik and cert-manager `v1.21.3`. SSH and HTTP/HTTPS are public; port 6443 is not. SSH accepts keys only, for `root` and `turva-deploy` alone: passwords and keyboard-interactive login are refused, before PAM is reached. Root signs in with a key, never a password. TCP forwarding stays on for administrators, because the Kubernetes API is reached through SSH; the deployment key's `restrict` option still blocks it for `turva-deploy`. After changing the SSH file, run `sshd -t` before `systemctl reload ssh`, and check a fresh key login before closing the session you made the change from. The `turva-test` namespace enforces the restricted pod security standard. Application/frontend containers run as uid 1000 without a service-account token. PostgreSQL runs as uid 999 with a separate non-superuser application role. Network policies restrict database access to application, migration and scanner-watch pods, application access to the frontend, and malware scanner access to application and scanner-watch pods.

The trusted host files are installed by an administrator, not by each selected branch:

| Repository source                          | Installed path                              |
| ------------------------------------------ | ------------------------------------------- |
| `helm/turva/`                              | `/opt/turva-test/chart/`                    |
| `s/deployment/apply-test`                  | `/opt/turva-test/deploy`                    |
| `s/deployment/receive-test`                | `/usr/local/sbin/turva-test-receive`        |
| `s/deployment/cluster-test.yaml`           | Administrator-applied cluster prerequisites |
| `s/deployment/containerd-apparmor-profile` | `/etc/apparmor.d/cri-containerd.apparmor.d` |
| `s/deployment/sshd-test.conf`              | `/etc/ssh/sshd_config.d/90-turva-test.conf` |

Keep these root-owned and not writable by `turva-deploy`. Install the chart and `apply-test` with `just test-host-install`, from an up-to-date checkout on a computer with root SSH access to the server. It copies reviewed `main` to a root-only folder on the server and runs `s/deployment/install-test-files` from that copy. That script shows every change, asks before installing, keeps time-stamped backups in `/root` and refuses while a deployment is running. Afterwards it names any key the chart reads that `turva-runtime` lacks, with the same check every deployment makes before it stops anything. It installs nothing else: if the receiver, SSH file or AppArmor profile differs from `main`, apart from comments, it stops, and an administrator installs those by hand after inspecting the change. So when the receiver has changed, install it by hand first, then run `just test-host-install`. Until both are installed, every deployment is refused at a command or usage check, before anything stops: an older receiver sends a command the new deploy script refuses, and a newer receiver sends a pause check an older deploy script refuses. CI's chart job renders and lints the chart on `main`. A branch deployment changes images, not these controls. Set a restrictive umask when generating the runtime secret. Create `turva-runtime` in namespace `turva-test` with independent random `SECRET_KEY`, `DB_PASSWORD` and `POSTGRES_PASSWORD` values; do not print them. It is created once, not regenerated on deploy. Application pods receive only the first two. Changing PostgreSQL password values requires an explicit database password change; changing a Secret alone does not rotate an existing database.

### Email

The chart sends email by SMTP: invitations, email confirmation, password resets and the malware scanner's alerts. Port 587 with TLS is set in `helm/turva/values.yaml`. The host, login and sending address are in `turva-runtime`, so a change of provider or sending domain needs no chart change. The application refuses to start the SMTP backend without a host and a sending address, so an administrator does these jobs before the first deployment of a commit that sends by SMTP. Until then, the deployment's Secret check stops it before anything is stopped.

1. **Add `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM_ADDRESS` to `turva-runtime`**, without printing them: write `{"stringData": {"SMTP_HOST": "...", "SMTP_USER": "...", "SMTP_PASSWORD": "...", "SMTP_FROM_ADDRESS": "..."}}` to a root-only file, then run `k3s kubectl -n turva-test patch secret turva-runtime --type merge --patch-file /secure/path`. With Mailgun, the host is `smtp.mailgun.org`, or `smtp.eu.mailgun.org` for a domain in the EU region. The login, password and an address on the sending domain come from that domain's SMTP credentials.
2. **While a Mailgun sandbox domain is in use, authorise every recipient in Mailgun.** A sandbox delivers only to its authorised recipients, so add each tester's address and every `SCANNER_ALERT_EMAILS` address. Its mail tends to land in spam.
3. **Check a password reset arrives**, once the deployment has finished, by asking for one at an authorised address.

### Workshop reminders

The chart has a `reminders` CronJob that emails each safety file's accountable CSO when a workshop is due ([ADR 0019](https://github.com/turva-uk/turva/blob/main/specifications/adr/0019-workshop-dates-are-recorded.md)). It is off: `reminders.enabled` is false in `helm/turva/values.yaml`, so the job stays suspended and `REMINDERS_ENABLED` is false. Turning it on is a change to that file through a reviewed pull request. It mounts the evidence to read the safety files and writes nothing to them. See [Workshop reminders](reminders.md).

Before it changes anything, and again just before it migrates, the deploy script asks any `reminders` or `scanner-watch` run still going to stop, and waits for it. A run counts from the moment its Job exists, before its pod does. It sends the run's first process a stop signal through `k3s kubectl exec`, again each time it looks, and never deletes the pod, which would kill it part-way through an email. A reminder run stops before its next safety file, and the next hourly run sends the rest. The scanner check finishes its one check. If a run is still going after 13 minutes, the deployment stops there, before migrating, and says to inspect it. When that happens at the first ask, the site is still serving. At the second ask the site has already stopped, and it stays stopped until a deployment finishes.

This came with a change to `apply-test`, so the first deployment after it merges needs the new copy on the server:

1. **Install the new `apply-test` from reviewed `main`** with `just test-host-install`, as above. Until then, every deployment is refused with "an administrator must run just test-host-install", before anything stops.

### Malware scanner

The chart runs ClamAV's `clamd` beside the application, and a `scanner-watch` CronJob that emails an alert before the scanner stops uploads ([ADR 0013](https://github.com/turva-uk/turva/blob/main/specifications/adr/0013-scan-supplier-uploads-with-clamav.md)). The application refuses to start without either, so an administrator does these jobs before the first deployment of a commit that has them. Until then, such a deployment stops at the migration Job's system check, with serving left off.

1. **Add `SCANNER_ALERT_EMAILS` to `turva-runtime`**, a comma-separated list of the people to tell, without printing it: write `{"stringData": {"SCANNER_ALERT_EMAILS": "..."}}` to a root-only file, then run `k3s kubectl -n turva-test patch secret turva-runtime --type merge --patch-file /secure/path`. Application pods fail to start without this key.
2. **Install the new chart and `apply-test` from reviewed `main`** with `just test-host-install`, as above. The deploy script now waits up to 15 minutes for the scanner's first start, which downloads its signatures.
3. **Check the node has room for `clamd`.** It requests 1.5 GiB of memory and may use up to 3 GiB while new signatures load.
4. **Allow outbound HTTPS to ClamAV's mirrors**, `database.clamav.net`, so `freshclam` can update the signatures. Uploads are refused once they are 7 days old.
5. **Check every `SCANNER_ALERT_EMAILS` address can receive email**, as "Email" above sets out. While a sandbox is in use, an address that is not an authorised recipient receives no alert.
6. **Check the scanner catches something, once the deployment has finished.** A clean upload passing shows only that the scanner answered, so upload the EICAR test file too: a harmless string every scanner treats as a virus. The repository holds no such file, so make one from a checkout with the local stack running:

   ```bash
   docker compose exec -T web python -c "import io, sys, zipfile; from app.safetyfiles.scanners import EICAR; out = io.BytesIO(); src = zipfile.ZipFile('safety_file/tests/fixtures/supplier/example-dcb0129.docx'); dst = zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED); [dst.writestr(i, src.read(i.filename)) for i in src.infolist()]; dst.writestr('customXml/eicar.txt', EICAR); dst.close(); sys.stdout.buffer.write(out.getvalue())" > ~/eicar-in-dcb0129.docx
   ```

   It is the fictional example document with the EICAR string added as one more part, so Turva's own checks pass it and only the scanner can refuse it. The command writes it to your home folder, outside the checkout: Git does not ignore it, so a commit made in the checkout would pick it up. Upload it to a disposable safety file adopted into an organisation where you are an appointed CSO. Expect a refusal naming `Eicar-Test-Signature` and no new source number, and `Malware scan of an upload: result=infected` in `k3s kubectl -n turva-test logs deployment/turva-web`.

`./s/checks/helm-chart` checks all three chart phases and rejects serving with migrations enabled. In each phase it also checks that the malware scanner runs restricted and that its watch runs only while serving, with no evidence mounted. It checks too that email goes out by SMTP, with the scanner's watch reading the SMTP login from the Secret. It needs Helm but does not contact a cluster. CI installs the reviewed, checksum-verified Helm pin and runs the same command. Generic YAML formatters skip Helm templates because they cannot parse their template syntax.

Provision cert-manager from the official chart before applying the cluster prerequisites:

```bash
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
helm upgrade --install cert-manager https://charts.jetstack.io/charts/cert-manager-v1.21.3.tgz \
  --namespace cert-manager --create-namespace --set crds.enabled=true --wait --timeout 5m
```

The issuer uses Let's Encrypt HTTP-01 through Traefik. DNS must reach this host on ports 80 and 443. Runtime credentials and the ACME account key remain cluster secrets, encrypted at rest by K3s. TLS does not provide a backup of these secrets.

### Deployment identity and GitHub setup

The `turva-deploy` account has no writable home or SSH configuration and no unrestricted sudo. Its root-owned `authorized_keys` entry uses `restrict` and this forced command, with the embedded quotes escaped for `authorized_keys`:

```text
sudo -- /usr/local/sbin/turva-test-receive "$SSH_ORIGINAL_COMMAND"
```

Its only passwordless sudo entry permits `/usr/local/sbin/turva-test-receive *`; that receiver validates its single argument before doing anything. Validate sudoers with `visudo -cf`. Keep SSH's normal environment restrictions and do not enable agent forwarding. Test that `ssh` with this key and command `id` is refused. The key is still a deployment capability, not protection against malicious application code chosen by an operator.

Create the `turva-test` environment and its main-only branch policy through [the reviewed Terraform process](github-settings.md). Apply only from merged, up-to-date `main`, after a fresh plan and administrative approval. Then set environment secrets:

- `DEPLOY_KEY`: the dedicated CI SSH private key, not the Bitwarden administration key.
- `DEPLOY_KNOWN_HOSTS`: the independently pinned server host-key entry for its deployment IP. Never obtain this with an unverified `ssh-keyscan` in CI.

Use `gh secret set --env turva-test NAME < /secure/path` without putting values in shell arguments or logs. The resolver checks that the environment exists with exactly the main-only branch policy before allowing later jobs. This prevents a first dispatch from creating an unprotected empty environment through its Actions environment reference.

Marcus Baw owns this deployment identity. Rotate it by generating a replacement outside the repository, replacing the authorised public key and environment secret, verifying a deployment, then removing the old private copy. Revoke it on suspected disclosure, a change of operators or retirement of this host. Review environment-secret access and the forced command during that rotation. No automatic rotation schedule is implemented.

### Inspect a failed deployment

Run these on the host as its administrator:

```bash
k3s kubectl -n turva-test get pods,jobs,pvc,certificate
k3s kubectl -n turva-test describe job <migration-job>
k3s kubectl -n turva-test logs job/<migration-job>
helm -n turva-test history turva
```

Application logs can contain console-mail bearer links. Do not copy them into Actions logs, issues or shared transcripts. Keep a failed migration's pod/logs until inspected. A new deployment removes completed or failed Jobs from the previous Helm revision, so capture any needed diagnostic evidence privately first. If a migration partially applied, fix forward or restore a verified compatible database/evidence pair. Do not automatically resume the old release.

### Upgrade older team records

A safety file created before mitigation members were recorded (ADR 0015) has a team record with no `members` list. Turva cannot read its team, so the file opens for nobody and its organisation's CSOs see it listed as unavailable. On the host, list them first, then upgrade them, naming the active account each commit is attributed to:

```sh
k3s kubectl -n turva-test exec deployment/turva-web -- python manage.py upgrade_team_files --author <email>
k3s kubectl -n turva-test exec deployment/turva-web -- python manage.py upgrade_team_files --author <email> --apply
```

Each upgrade is one new commit that adds the empty list and changes nothing else, and the index is rebuilt afterwards. A file with uncommitted changes is skipped and left for inspection. The command runs only on a development stack, where it is `just upgrade-team-files`, and on test.turva.org. It refuses anywhere else.

## Storage, email and readiness limits

The evidence, database and malware signature claims use `turva-local-retain`, backed by this server's local disk. The signatures are not evidence, so their claim is not kept on uninstall. Both PVCs are retained on Helm uninstall and their PVs have a `Retain` reclaim policy. This does not protect against host loss, administrator deletion or corruption. Local-path requested sizes are not filesystem quotas. Image imports also accumulate on the node; monitor disk use and prune only inspected unused images, never evidence or database volumes.

This test deployment deliberately uses the official PostgreSQL image directly rather than introducing a community database chart before the production backup/storage design is settled. It does not satisfy ADR 0008's production database, storage, fencing or restore acceptance. Off-server backups, compatible Git/database recovery points and a restore drill remain required before real evidence is accepted. Never reset or reseed test evidence during a deployment.

Ubuntu 26.04's AppArmor stacking restrictions exposed [containerd #14485](https://github.com/containerd/containerd/issues/14485): the default container profile denied PostgreSQL's own internal signals to peers labelled `cri-containerd.apparmor.d//&unconfined`. Kernel audit logs confirmed these denials; a synchronous-I/O probe did not reliably fix startup. The host profile in `s/deployment/containerd-apparmor-profile` preserves containerd v2.3.7's rootful default and adds only exact same-profile stacked signal/ptrace peers. AppArmor and seccomp stay enabled, and no host-hardening sysctl is disabled. Load it with `apparmor_parser -r /etc/apparmor.d/cri-containerd.apparmor.d`, and order `k3s.service` after `apparmor.service` so it is loaded before containerd on reboot. Revalidate this host-specific workaround against the upstream template after runtime upgrades; remove it when the shipped profile handles stacking correctly. Do not broaden the peer rule to arbitrary profiles.

A failed first PostgreSQL initialisation can leave an existing data directory without the application role/database: inspect and finish that initialisation deliberately, rather than delete the volume or assume changing a Secret will repair it.

Email goes out by SMTP, as "Email" above sets out. While a Mailgun sandbox is in use, only its authorised recipients receive anything, so invite only testers whose addresses are authorised. To establish a named administrator, run `k3s kubectl -n turva-test exec -it deployment/turva-web -- python manage.py createsuperuser` on the host; this changes account state and must be an intentional administrative action. Do not seed a shared default password.

The public site serves React at account and safety-file page routes, including verification/reset links. Only API, Django administration, static files and health routes proxy to Django. The interim Django screens remain available through Docker Compose, not under a second colliding set of public test-site routes. This is a test-only exception to ADR 0008's wider interim-screen routing requirement, not removal of those views.

## Suggested human check

Allow 10 minutes after the workflow is merged and configured. Use the deployed branch/commit recorded in the run summary, starting at `https://test.turva.org`, with a named verified CSO test account and fictional data. Creating and changing evidence below is deliberate; use a new disposable file, not someone else's existing case.

1. Open the site over HTTPS and refresh `/login` directly. Expect a valid certificate, the React login page and no redirect loop. Check the narrow-screen layout and keyboard focus.
2. Sign in, open the profile and create a fictional safety file. Expect a working session, successful CSRF-protected saves and an attributed saved file.
3. Add a fictional hazard, then open its edit form in two tabs. Save one change, then submit the stale tab. Expect a conflict with the second draft retained, not an overwrite.
4. Record the file's full source reference and a distinctive phrase. Manually deploy the same trusted branch through Actions. Expect a brief outage, then the same account session, phrase and evidence history after refresh.
5. Open a draft PDF and inspect its source reference and draft warning. Expect the downloaded evidence to match the opened version; it is not clinical approval.

Migration-failure recovery and an interrupted writer require separate isolated fixtures and operator checks; do not induce either against this shared instance. Suggested human checks are not reported as passed until a person supplies results.
