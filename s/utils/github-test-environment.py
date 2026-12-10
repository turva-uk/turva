"""Validate the bounded test-environment discovery response before planning."""

import json
import sys
from typing import Any


def find(value: Any) -> bool:
    if (
        not isinstance(value, dict)
        or type(value.get("total_count")) is not int
        or not isinstance(value.get("environments"), list)
        or value["total_count"] != len(value["environments"])
        or value["total_count"] > 100
    ):
        raise ValueError("Invalid or incomplete environment listing; inspect before planning")
    names = []
    for item in value["environments"]:
        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
            raise ValueError("Invalid environment identity")
        names.append(item["name"])
    if len(set(names)) != len(names):
        raise ValueError("Duplicate environment identities")
    return "turva-test" in names


if __name__ == "__main__":
    try:
        print("exists" if find(json.load(sys.stdin)) else "absent")
    except (ValueError, TypeError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
