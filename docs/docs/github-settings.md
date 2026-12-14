# GitHub settings

Turva's desired GitHub repository settings live in `terraform/github/` and are reviewed through pull requests. Merging these files does not apply them. An administrator must separately approve and run an apply.

Terraform manages GitHub settings only. The [test deployment](test-deployment.md) uses K3s and a manual Actions workflow. Its environment and main-only deployment policy are also managed here; runtime secrets are uploaded separately. The MBPCC production acceptance work in [ADR 0008](https://github.com/turva-uk/turva/blob/main/specifications/adr/0008-kubernetes-and-helm-deployment.md) remains outstanding.

## Desired protection for the default branch

The `main` ruleset requires a pull request, and blocks deletion and force pushes, with no bypass actors. A pull request needs no approval: its author may merge it once every required check has passed. A review is still welcome, and a review that asks for changes blocks the merge until it is answered or dismissed. Stale approvals are dismissed on each new push, so an approval always describes the latest commit.

The required checks are the jobs CI runs on every pull request, listed in `terraform/github/rulesets.tf` and pinned to GitHub Actions, so only a real Actions run can satisfy one. A test in `s/tests/terraform.bats` fails when that list and the workflows' job names differ, so renaming or adding a job means updating the list in the same pull request. "Build Zensical docs" is not required, because it runs only when the docs change. A pull request need not be up to date with `main` before it merges: CI runs again on `main` after each merge. Resolved review threads and code-owner review are not required. An administrator can disable the ruleset in an emergency, but must obtain approval and record the reason; that is not a routine merge path.

GitHub enforces applied settings without Terraform continuing to run. An administrator can also change them manually. A later plan may propose replacing those manual changes: inspect it and decide whether to update the files or restore the reviewed policy.

## Running it

Use `./s/terraform`, or the optional `just` aliases below. The wrapper needs Docker, `curl` and Python 3.10 or later. Terraform and its provider run in the pinned container; neither needs installing on the host.

```bash
just terraform-init    # j tfi: once, and after the provider version changes
just terraform-plan    # j tfp: reads GitHub; updates local imports, not settings
just terraform-apply   # j tfa: makes the change
```

For example, `./s/terraform plan -no-color` works without Just. Extra arguments pass through, except alternate state/configuration flags, which could separate the import from the state being planned. Only the default workspace and state are supported.

CI runs `./s/terraform init -backend=false -lockfile=readonly` and `./s/terraform validate` without GitHub credentials. These validate the configuration and locked provider schema; they do not prove the current live settings or apply anything.

### The token

Planning and applying need a token. Set `GITHUB_TOKEN`, or sign in with `gh`: the wrapper uses `gh auth token` only when `GITHUB_TOKEN` is empty. Scope a fine-grained token to `turva-uk/turva`, never commit it, and grant Administration read/write only to the administrator who applies settings.

A read-only token can read public rules, but [GitHub omits bypass actors unless the caller can write the ruleset](https://docs.github.com/en/rest/repos/rules#get-a-repository-ruleset). Do not treat a metadata-only plan as a complete review of existing bypasses. Use an appropriately authorised administrator identity for the final plan and apply.

## When to apply

Apply only after explicit administrative approval, from an up-to-date, reviewed `main`. Inspect a fresh plan first and coordinate with other administrators. No workflow applies these settings automatically.

## The state

Terraform records IDs and configuration in the local, ignored `terraform/github/terraform.tfstate`. Treat state, variable files and saved plans as private, not as guaranteed secret-free files. Use the ignored `.tfplan` extension for saved plans; arbitrary output names are not automatically ignored. There is no shared backend or cross-machine lock: only one administrator should apply at a time.

Before each plan and apply, the wrapper discovers existing repository-owned rulesets over all API pages, then imports any missing from local state. Inherited organisation rulesets are not adopted. Duplicate names, incomplete identities, wrong targets and failed or excessive pagination stop the operation before importing anything. This reduces duplicate creation; it cannot prevent another administrator changing GitHub between discovery and apply.

The supported configuration uses ordinary top-level `github_repository_ruleset` blocks whose literal Terraform label equals the GitHub name, such as `resource "github_repository_ruleset" "main"` with `name = "main"`. Keep names unique. Computed names, modules, additional resource types or a different state layout need a wrapper change and regression tests before use. A name absent from GitHub is left for Terraform to propose creating.

The existing Actions-backed Pages site is managed separately as `github_repository_pages.docs`, without adopting unrelated repository settings. The wrapper refuses plan/apply until it is imported with `./s/terraform import github_repository_pages.docs turva`. The [public website cutover](public-website.md) records domain verification, Cloudflare DNS, certificate ordering and the explicit bootstrap option; settings are still applied only from reviewed, merged `main` after approval.

The explicit additional resources `github_repository_environment.turva_test` and `github_repository_environment_deployment_policy.turva_test_main` define a `turva-test` environment that accepts deployment jobs only from the `main` branch, not tags. The manually selected application source is a separate input built without deployment credentials. This test environment does not require a second human approval for each manual dispatch; production environment approval policy remains a separate decision.

The wrapper permits creating an absent test environment, but refuses an existing one unless both resources have been imported into the default local state. It validates a complete environment listing of at most 100 entries and fails on an incomplete response rather than assuming absence. Inspect existing settings and list the deployment branch policies before importing:

```bash
gh api repos/turva-uk/turva/environments/turva-test/deployment-branch-policies
./s/terraform import github_repository_environment.turva_test turva:turva-test
./s/terraform import github_repository_environment_deployment_policy.turva_test_main turva:turva-test:POLICY_ID
./s/terraform plan
```

Use the existing branch policy's actual ID after checking its type and pattern. If no policy exists, or settings differ, stop and reconcile them explicitly rather than inventing an import ID or deleting the environment and its secrets. Other environments, policies and resource types are not automatically adopted. The `turva-test` environment secrets are deliberately outside Terraform state.

`s/tests/terraform.bats` tests discovery and refusal paths with stand-ins; it makes no real GitHub changes.

## Versions

- **Terraform** - the image in `.pre-commit-config.yaml`, pinned by digest. The same image runs formatting, validation and the administrative wrapper.
- **The GitHub provider** - pinned in `terraform/github/versions.tf`, with committed checksums in `terraform/github/.terraform.lock.hcl`.
