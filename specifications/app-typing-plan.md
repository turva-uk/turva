# Django application typing plan

<!-- cspell:ignore kwargs mktemp PYTHONPATH PYTHONDONTWRITEBYTECODE testserver -->

The #118 assessment finds **42 errors in 11 files** with Django and DRF plugins, checking 95 source files. It does not enable application-wide enforcement or fix these findings. #117 and #129-#131 enforce strict checking outside `app/`; whole-repository coverage remains #132.

## Measured baseline

Measured on 9 December 2026 against unchanged commit `a740407855e0201b1ed6063cedd09c01066b1d74`, using Python 3.14.10, mypy 2.4.1, Django 6.1.3, django-stubs 6.1.3, djangorestframework-stubs 3.18.2 and types-PyYAML 6.0.12.20261122. Application dependencies came from that commit's `app/requirements.dev.txt`. The assessment exited 1, as expected for reported typing errors. It needed no database connection.

The separate [assessment configuration](app-typing-baseline.toml) enables both plugins, keeps strict Django settings/model checks and uses `strict = false`. Unannotated function bodies are largely unchecked: 42 is a count of reported diagnostics, not the application's complete typing backlog, a defect count or evidence of safety. Eighteen diagnostics arise from one form constructor forwarding `*args: object` and `**kwargs: object` into Django's more specific signature.

| Error code       | Count |
| ---------------- | ----: |
| `arg-type`       |    23 |
| `union-attr`     |     8 |
| `import-untyped` |     4 |
| `assignment`     |     2 |
| `var-annotated`  |     2 |
| `return-value`   |     2 |
| `attr-defined`   |     1 |
| Total            |    42 |

| File                               | Count | Finding group                                                        |
| ---------------------------------- | ----: | -------------------------------------------------------------------- |
| `app/accounts/forms.py`            |    23 | Constructor forwarding, optional cleaned data and return types       |
| `app/safetyfiles/documents.py`     |     6 | Markdown imports, collection annotations and incompatible assignment |
| `app/safetyfiles/pdf_worker.py`    |     2 | WeasyPrint import and Beautiful Soup attribute assignment            |
| `app/api/serializers.py`           |     2 | Optional context and nested validation-error types                   |
| `app/api/views.py`                 |     2 | Authenticated-user narrowing                                         |
| `app/accounts/views.py`            |     2 | Authenticated-user narrowing                                         |
| `app/accounts/models.py`           |     1 | Custom user-manager generic                                          |
| `app/safetyfiles/pdf_export.py`    |     1 | Optional team narrowing                                              |
| `app/accounts/decorators.py`       |     1 | Authenticated-user narrowing                                         |
| `app/safetyfiles/views.py`         |     1 | Authenticated-user narrowing                                         |
| `app/accounts/tests/test_views.py` |     1 | Optional regex match                                                 |

## Reproduce safely

The Django plugin imports application settings and models. Run only trusted source in an isolated export and virtual environment, never with production credentials or real evidence. Use a fresh empty scratch directory for `audit`; do not overwrite an existing export. Commands below run from the repository root with Bash and `uv` installed. The tracked assessment configuration comes from this branch; the assessed application source comes from the recorded baseline commit.

```bash
audit="$(mktemp -d)"
config="$PWD/specifications/app-typing-baseline.toml"
git archive a740407855e0201b1ed6063cedd09c01066b1d74 | tar -x -C "$audit"
uv venv --python 3.14.10 "$audit/.typing-env"
uv pip install --python "$audit/.typing-env/bin/python" \
  -r "$audit/app/requirements.dev.txt" \
  mypy==2.4.1 django-stubs==6.1.3 djangorestframework-stubs==3.18.2 \
  types-PyYAML==6.0.12.20261122
(
  cd "$audit"
  env -i PATH="$PATH" HOME="$HOME" PYTHONPATH="$audit" \
    PYTHONDONTWRITEBYTECODE=1 \
    SECRET_KEY=fictional-mypy-assessment-only DEBUG=true \
    DB_HOST=127.0.0.1 DB_PORT=1 DB_USER=fictional \
    DB_PASSWORD=fictional DB_DATABASE=fictional \
    ALLOWED_HOSTS=localhost,127.0.0.1,testserver \
    "$audit/.typing-env/bin/python" -m mypy --config-file "$config" app
)
```

The expected final result is `Found 42 errors in 11 files (checked 95 source files)` and exit 1, not a green gate. Retain the full diagnostic output privately when comparing a later revision. Tool or dependency changes can change the diagnostic count. Do not use `--install-types`, broad ignores or application runtime changes to make this baseline appear green. The normal hook does not load this configuration or settings and does not need any of these environment variables.

## Bounded rollout

Each stage is a separate reviewed change with its own measured before/after diagnostics. Do not treat a falling non-strict error count as completed strict coverage.

1. Resolve third-party boundaries: review Markdown stubs and a narrowly typed WeasyPrint adapter or local stubs. Check maintenance and compatibility before admitting dependencies. Do not suppress imports across the application.
2. Type the custom user manager, form constructor forwarding, cleaned-data results and authenticated request boundary. Preserve runtime anonymous/unverified refusals: a cast is not an authentication check. Exercise PostgreSQL authentication, CSRF and revocation tests before enforcement.
3. Type document conversion, PDF attributes, optional team values and serializer error structures. Preserve source fidelity, fail-visible unsupported content, controlled export scope and live file authority. Run existing real-engine PDF and document refusal tests; do not silently change behaviour to satisfy stubs.
4. Annotate remaining application functions, fixtures and tests in bounded modules. Measure again with `check_untyped_defs`, then introduce strict per-module checking only where it passes. Assert optional regex matches in tests rather than suppressing them. Keep any temporary exception explicit, narrow and tied to a follow-up.
5. Enable strict Django/DRF checking in the routine gate once the entire application passes. Extend the shared routing policy and negative probes at the same time; keep non-Django storage checking independent of settings. Only then complete #132 by comparing the enforced scope with every tracked Python source, including entry points, tooling, tests, migrations and future folders.

For each stage, run `./s/lint`, `./s/test` and representative negative typing probes. Permission, audit, risk or evidence-rendering changes need their normal safety review and `SAFETY.md` update; typing must not weaken those invariants. No safety hazard is closed by this assessment.
