"""Draw a supplier PDF's pages in a process of their own.

PDFium is native code reading an untrusted document, so it runs here, not
in the web worker: with no Django settings, database or secrets, with
limits on memory and CPU time, and the parent's limit on wall time. This is
resource containment, as ADR 0005's PDF exports have, not a general-purpose
sandbox for untrusted code.

Run as `python -m app.safetyfiles.page_worker <input> <output> pages` for
every page's size, as JSON, or `... page <n>` for page `n` as a PNG.
"""

from __future__ import annotations

import json
import resource
import sys
from pathlib import Path

from safety_file.errors import ValidationError
from safety_file.sources.pdf_pages import pdf_page_picture, pdf_pages

#: The exit code for a refusal whose reason is printed as JSON.
REFUSED = 2
#: The exit code for a page the document does not have.
NO_SUCH_PAGE = 3

CPU_SECONDS = 20
MEMORY_BYTES = 1024**3


def main() -> None:
    resource.setrlimit(resource.RLIMIT_CPU, (CPU_SECONDS, CPU_SECONDS))
    resource.setrlimit(resource.RLIMIT_AS, (MEMORY_BYTES, MEMORY_BYTES))
    input_path, output_path, mode, *rest = sys.argv[1:]
    data = Path(input_path).read_bytes()
    max_bytes = len(data)

    try:
        if mode == "pages":
            sizes = [size.to_dict() for size in pdf_pages(data, max_bytes=max_bytes)]
            Path(output_path).write_text(json.dumps(sizes), encoding="utf-8")
            return

        picture = pdf_page_picture(data, int(rest[0]), max_bytes=max_bytes)
    except ValidationError as exc:
        print(json.dumps({"detail": str(exc)}))
        raise SystemExit(REFUSED) from None

    if picture is None:
        raise SystemExit(NO_SUCH_PAGE)
    Path(output_path).write_bytes(picture)


if __name__ == "__main__":
    main()
