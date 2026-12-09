# Django application typing plan

<!-- cspell:ignore kwargs mktemp PYTHONPATH PYTHONDONTWRITEBYTECODE testserver -->

The #118 assessment finds **42 errors in 11 files** with Django and DRF plugins, checking 95 source files. We are keeping the working checks for storage, its tests, demo, `manage.py` and Python tooling (#117 and #129-#131), and deferring Django-wide and whole-repository enforcement (#132). The findings do not justify interrupting application delivery to make every file pass mypy.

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

## Decision: defer wider enforcement

Review of the reported lines found mostly annotation, inference and framework-stub mismatches, not confirmed production defects. Besides the eighteen constructor-forwarding diagnostics, six concern authenticated users whose views already have runtime permission checks, five concern a parent form's optional return annotation, and four concern missing third-party type information. The remaining findings include collection/manager inference, a repeated team lookup, serializer assumptions and an unchecked regex match in a test.

This review does not prove the application has no type-related bugs. It does mean that eliminating all 42 diagnostics is not currently a useful delivery goal. Small clarity improvements can accompany work in those areas; any demonstrated behavioural defect should get its own regression test and fix, whether or not mypy reports it.

There is no scheduled rollout to strict application-wide typing. Revisit only when a concrete benefit warrants the maintenance cost, starting with a bounded module rather than blanket enforcement. Keep storage checks independent of Django settings and preserve runtime permissions, evidence fidelity and safety rules; do not add casts or change application behaviour merely to make the checker green. No safety hazard is closed by this assessment.
