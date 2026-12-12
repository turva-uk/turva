# Codebase overview

Turva's web interface is a React and Mantine application over a Django REST Framework API. The API calls the services that own evidence writes and access checks. See [the technical overview](../technical-overview.md) and [ADR 0003](https://github.com/turva-uk/turva/blob/main/specifications/adr/0003-react-frontend-over-drf.md).

## Application and interface

- `frontend/`: the React application, built with Vite.
- `app/config/`: Django settings, URLs and server entry points.
- `app/accounts/`: users, registration, email verification and authentication.
- `app/safetyfiles/`: safety-file API endpoints and application services.
- `app/templates/` and `app/static/`: interim server-rendered screens and assets.

Authentication uses Django's database-backed sessions, with CSRF protection for unsafe requests. PostgreSQL holds accounts, operational access identities and an index over the safety-file repositories; it is not the authoritative store for safety evidence.

## Safety-file storage

The standalone `safety_file/` package has no web-framework dependency. It reads and writes Clinical Safety Management Files, enforcing derived risk levels, explicit commit attribution and identifiers that are never reused. Each safety file is a separate Git repository containing a Zensical documentation site.

See the [storage-layer reference](safety-file/index.md), [safety-file layout](https://github.com/turva-uk/turva/blob/main/specifications/safety-file-layout.md) and [architecture principles](https://github.com/turva-uk/turva/blob/main/specifications/architecture-principles.md).
