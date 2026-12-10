"""Resolve a manually chosen same-repository branch or PR, without running its code."""

import json
import os
import re
import sys
from collections.abc import Callable
from typing import Any
from urllib.parse import quote
from urllib.request import Request, urlopen

REPOSITORY = "turva-uk/turva"


def resolve(branch: str, pr: str, fetch: Callable[[str], Any]) -> str:
    if bool(branch) == bool(pr):
        raise ValueError("Choose exactly one branch or PR number")
    if pr:
        if not re.fullmatch(r"[1-9][0-9]{0,8}", pr):
            raise ValueError("PR must be a positive number")
        value = fetch(f"pulls/{pr}")
        if value["state"] != "open" or value["head"]["repo"]["full_name"] != REPOSITORY:
            raise ValueError(
                "Only open PRs from this repository may be deployed; forks are refused"
            )
        sha = value["head"]["sha"]
    else:
        # GitHub resolves only refs/heads here, not an ambiguous tag or SHA.
        if not branch or len(branch) > 200 or any(c.isspace() for c in branch):
            raise ValueError("Invalid branch name")
        value = fetch(f"git/ref/heads/{quote(branch, safe='')}")
        if value["ref"] != f"refs/heads/{branch}" or value["object"]["type"] != "commit":
            raise ValueError("The selected ref is not this repository's branch")
        sha = value["object"]["sha"]
    if not isinstance(sha, str) or not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("GitHub returned an invalid commit identity")
    return sha


def fetch(path: str) -> Any:
    request = Request(
        f"https://api.github.com/repos/{REPOSITORY}/{path}",
        headers={
            "Authorization": f"Bearer {os.environ['GH_TOKEN']}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2026-03-10",
        },
    )
    with urlopen(request, timeout=30) as response:  # nosec B310 - fixed GitHub HTTPS origin.
        return json.load(response)


def check_environment(fetch: Callable[[str], Any]) -> None:
    environment = fetch("environments/turva-test")
    policy = environment.get("deployment_branch_policy")
    if policy != {"protected_branches": False, "custom_branch_policies": True}:
        raise ValueError("Apply the reviewed turva-test environment policy before deploying")
    policies = fetch("environments/turva-test/deployment-branch-policies?per_page=100")
    entries = policies.get("branch_policies")
    if (
        policies.get("total_count") != 1
        or not isinstance(entries, list)
        or len(entries) != 1
        or entries[0].get("name") != "main"
        or entries[0].get("type") != "branch"
    ):
        raise ValueError("turva-test must permit only the main branch, not tags or other refs")


if __name__ == "__main__":
    try:
        check_environment(fetch)
        print(resolve(os.environ.get("DEPLOY_BRANCH", ""), os.environ.get("DEPLOY_PR", ""), fetch))
    except (ValueError, KeyError, TypeError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
