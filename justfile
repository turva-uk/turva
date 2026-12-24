set shell := ["bash", "-c"]

# These recipes are thin wrappers over the scripts in s/, which are the single
# implementation of each repeated process (see s/README.md). Keeping the logic
# in one place matters: when the two drifted, the `docs` recipe was left
# building a frontend that no longer exists and serving with mkdocs after the
# migration to Zensical.
#
# Use `just` for the short aliases, or call ./s/<script> directly. Both work.

# Each developer's own global justfile, so their personal recipes run here as
# plain `just <recipe>`. Optional: skipped for anybody who has none. It must
# set nothing, such as `shell`, which this file sets, and must not reuse a
# recipe name from this file, or just will not load.
import? '~/.config/just/justfile'

default:
    @just --list


alias sd := start-dev
# Start the dev stack. Pass 'b' to rebuild images first.
start-dev build="":
    #!/usr/bin/env bash
    set -euo pipefail
    if [ "{{build}}" = "b" ]; then
        exec ./s/up --build
    fi
    exec ./s/up


alias dd := dev-down
# Stop the containers
dev-down:
    @./s/down


alias r := restart
# Restart all services or a specific service (e.g. 'j r api')
restart service="":
    @./s/restart {{service}}


alias l := logs
# Follow logs for all services or a specific service (e.g. 'j l api')
logs service="":
    @./s/logs {{service}}


alias c := clean
# Remove all containers, volumes, and cached images
clean:
    @./s/clean


alias t := test
# Run the test suite in the api container (e.g. 'j t -k login')
test *args:
    @./s/test {{args}}


alias pt := python-test
# Run only the unit tests
python-test:
    @./s/test /app/src/tests/unit -v


alias ti := test-integration
# Run only the integration tests
test-integration:
    @./s/test /app/src/tests/integration -v


alias tc := test-coverage
# Run all tests with an HTML coverage report
test-coverage:
    #!/usr/bin/env bash
    set -euo pipefail
    ./s/test /app/src
    echo "Coverage report generated in api/src/htmlcov/index.html"


alias pc := pre-commit
# Run every check CI enforces (pre-commit, including the Zizmor Actions audit)
pre-commit:
    @./s/lint


alias lint := pre-commit


# Switch on the git hooks in .githooks, so every commit runs pre-commit on
# the staged files. Once per clone: the setting is shared by every worktree.
# The path is relative on purpose, so git resolves it against the worktree
# that is committing, and each worktree runs its own branch's hook. Not
# `pre-commit install`, whose untracked hook nobody reviews, and which
# refuses to run once core.hooksPath is set.
setup:
    @./s/install-hooks


# Regenerate the pinned dependency locks from the .in declarations
lock:
    @./s/lock


alias d := docs
# Serve the documentation site at http://localhost:8001
docs:
    @./s/docs


alias dt := docs-test
# Build the documentation site and run its tests, as the docs CI job does
docs-test:
    @./s/docs-site/test

# Explicitly refresh measured floors, without ever lowering an existing floor.
# The suite-count extension needs the dev stack up for Django collection.
floors-update:
    @./s/floors/refresh


# GitHub repository settings, as code in terraform/github/. Each recipe runs
# ./s/terraform, which reads the rulesets already on GitHub before plan and
# apply, and takes the token from gh when GITHUB_TOKEN is not set. See
# docs/docs/github-settings.md.

alias tfi := terraform-init
# Set up Terraform for the GitHub settings (once, and after a provider bump)
terraform-init *args:
    @./s/terraform init {{args}}

alias tfp := terraform-plan
# Show what would change in the GitHub settings; changes nothing
terraform-plan *args:
    @./s/terraform plan {{args}}

alias tfa := terraform-apply
# Apply the GitHub settings (an admin, after the pull request merges)
terraform-apply *args:
    @./s/terraform apply {{args}}


alias thi := test-host-install
# Install the test server's chart and deploy script from main, after showing the changes (an admin)
test-host-install:
    @./s/deployment/install-test-host


alias rb := remove-branches
# Remove all local branches that have been merged into main
remove-branches:
    #!/usr/bin/env bash
    set -euo pipefail
    git fetch -p && git branch -vv | awk '/: gone]/{print $1}' | xargs -r git branch -d


alias aj := abbreviate-just
# Add a 'j' alias for 'just' to ~/.zshrc
abbreviate-just:
    #!/usr/bin/env bash
    set -euo pipefail
    alias_definition="alias j='just'"

    if grep -Fxq "$alias_definition" ~/.zshrc; then
        echo "Alias already exists in ~/.zshrc"
    else
        echo "$alias_definition" >> ~/.zshrc
        echo "Alias added to ~/.zshrc"
    fi

    echo "Run 'source ~/.zshrc' to apply the change to this terminal."


alias sb := storybook
# Start Storybook, the catalogue of shared components, on port 6006
storybook:
    @./s/frontend storybook


alias sbt := storybook-test
# Check every story with axe (WCAG 2.2 AA) in light and dark mode, as CI does
storybook-test:
    @./s/frontend test-storybook:ci


alias uss := user-story-screenshots
# Retake the Storybook user stories' screenshots, on a throwaway stack
user-story-screenshots *args:
    @./s/user-stories/screenshots {{args}}


alias gss := guide-screenshots
# Retake the in-app guides' screenshots, on a throwaway stack
guide-screenshots *args:
    @./s/guides/screenshots {{args}}


alias utf := upgrade-team-files
# Add the members list to older safety files' team records (dev and test.turva.org only)
upgrade-team-files *args:
    @./s/safety-files/upgrade-team-files {{args}}


alias pgu := postgres-upgrade
# Bring this stack's database across to the PostgreSQL version docker-compose.yml names
postgres-upgrade *args:
    @./s/postgres/upgrade {{args}}


alias ep := email-preview
# Render the styled emails with sample values, for Storybook's email previews
email-preview:
    @./s/emails/render-previews

# Draw the name in the styled emails' header, in Finlandica, as an image
email-name:
    @./s/emails/render-name
