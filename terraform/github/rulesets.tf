# Rules for main, the default branch. Every change reaches it through a pull
# request; nothing is pushed to it directly, force-pushed or deleted.
#
# A pull request needs no approval: its author may merge it once every
# required check has passed. A review is still welcome, and a review that
# asks for changes still blocks the merge until it is answered or dismissed.
# dismiss_stale_reviews_on_push clears an approval on every new push, so an
# approval always describes the latest commit.
#
# The required checks are the jobs CI runs on every pull request, each
# pinned to GitHub Actions (integration 15368), so only a real Actions run
# can satisfy it. The checks are named by their job names in
# .github/workflows/; renaming a job there means renaming it here too, or no
# pull request can merge. "Build Zensical docs" is left out on purpose: it
# runs only when the docs change, so requiring it would block every other
# pull request.
#
# strict_required_status_checks_policy is off, so a pull request need not
# be up to date with main before it merges. CI runs again on main after each
# merge, which catches two pull requests that pass alone but clash together.
#
# There are no bypass actors, administrators included. In an emergency an
# admin can switch the ruleset off in the repository's settings, and should
# say why in the pull request or issue that needed it.
#
# The Terraform name, "main", must match the name on GitHub: ./s/terraform
# finds an existing ruleset by its name and imports it before every plan.
locals {
  github_actions_integration_id = 15368

  required_checks = [
    "Dependency locks are reproducible",
    "Django tests",
    "Frontend (lint, types, tests, build)",
    "GitHub Actions security",
    "GitHub settings (Terraform validate)",
    "Helm chart",
    "Malware scanner (real ClamAV)",
    "Safety file storage layer",
    "Script tests (bats)",
    "Secret scan (gitleaks)",
    "Storybook accessibility (WCAG 2.2 AA, light and dark)",
    "Styling (pre-commit)",
  ]
}

resource "github_repository_ruleset" "main" {
  name        = "main"
  repository  = data.github_repository.turva.name
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }

  rules {
    deletion         = true
    non_fast_forward = true

    pull_request {
      required_approving_review_count = 0
      require_last_push_approval      = false
      dismiss_stale_reviews_on_push   = true
    }

    required_status_checks {
      strict_required_status_checks_policy = false

      dynamic "required_check" {
        for_each = local.required_checks

        content {
          context        = required_check.value
          integration_id = local.github_actions_integration_id
        }
      }
    }
  }
}
