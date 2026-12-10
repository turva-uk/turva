# Introduction

Turva manages clinical safety evidence for healthcare IT systems: hazards, risk assessments, mitigations and safety cases, with an attributable history in Git.

**Pre-release, under development.** Turva is not yet suitable for a safety case an organisation will rely on. It supports a Clinical Safety Officer's work; it does not make clinical decisions, certify safety or guarantee regulatory compliance. See the [current safety status](https://github.com/turva-uk/turva/blob/main/SAFETY.md) and [funded phase-one scope](https://github.com/turva-uk/turva/blob/main/specifications/phase-one-scope.md).

## Features

Each Clinical Safety Management File is a Git repository holding structured evidence and a documentation site. The web interface handles Git operations for the Clinical Safety Officer.

- Record hazards and mitigations, with risk levels derived from severity and likelihood.
- Keep attributable saved changes and check for conflicting edits.
- Read safety documents and download a version-specific draft PDF.

Supplier-document import and formal sign-off remain planned work, not completed features. [Get started locally](getting-started.md) or read the [technical overview](technical-overview.md).

## Technological stack

- React and Mantine over a Django REST Framework API
- Django web framework, with administration and interim server-rendered screens
- Gunicorn WSGI server
- Caddy reverse proxy
- PostgreSQL database, indexing the safety file repositories
- Git as the system of record for safety evidence
- Zensical for the generated safety documentation sites

## The backstory

The Turva platform has been in the making for some time. The original work is in many ways thanks to Dr Marcus Baw, when he created the [dcb-0129-cookiecutter](https://github.com/digital-clinical-safety-alliance/dcb0129-mkdocs-template) in July 2022. Joe Channing then added his wisdom to the pool when he completed his dissertation of clinical safety in code titled **DevSecRegOps: A framework for aiding security and compliance in modern healthcare software development** in May 2023. Dr Mark Bailey took the learnings from both Marcus and Joe and created the Digital Clinical Safety Platform (DCSP). The DCSP is a prototype, built back in November 2023. We gave a webinar back in September 2024, and had a lot of interest regarding the platform. We are now building out the DCSP as a production level platform, but felt the DCSP name was too long, does not slip off the tongue and not very catchy. We have decided on the name **Turva**.

## What is in a name?

The Turva team is:

- Dr Marcus Baw
- Joe Channing
- Dr Mark Bailey
- Dr Grant Vallance
- Nadia Kuftinoff

We all met in Finland at Mark's parent's summer house in July 2025. We were looking for a replacement for the Digital Clinical Safety Platform name. It seemed that all of the safety related English names and words had been taken. Then we looked at names and words from other countries. The word for safety in Finnish is **turva**. Turva seemed a great name, short, easy to say ("toor-va") and nodes at Finland as the origin story for the enterprise ready platform.
