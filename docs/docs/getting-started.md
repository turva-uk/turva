# Try Turva locally

This is a development setup for evaluating Turva with fictional data. It is not a production self-hosting guide. Turva is pre-release and not yet suitable for a real safety case an organisation will rely on; read the [current safety status](https://github.com/turva-uk/turva/blob/main/SAFETY.md).

For production-hosting documentation status, start with [self-hosting Turva](self-hosting/index.md).

## Prerequisites

- [Docker Engine and Docker Compose](https://docs.docker.com/engine/install/).
- Git and access to the [Turva source repository](https://github.com/turva-uk/turva).

The `s/` scripts are the normal entry points. Just is optional, not a prerequisite.

## Start a development instance

```bash
git clone https://github.com/turva-uk/turva.git
cd turva
cp app/.env.example app/.env
```

Edit `app/.env` before continuing. `SECRET_KEY` and database credentials have no defaults. Keep the file private and out of Git. Use disposable development credentials, never production secrets.

```bash
./s/manage migrate
./s/up
```

`./s/manage` uses a one-off container when the application is not running. `./s/up` starts the development stack and opens the React interface at <http://localhost:5173>. Django's API is at <http://localhost:8000>; Caddy is at <https://localhost> with an internal development certificate. Do not expose these development services to the internet.

The [fictional demo walkthrough](https://github.com/turva-uk/turva/blob/main/demo/README.md) explains the separate demo setup. Do not reset or reseed an existing instance unless you intend to change its data.

## Stop and inspect

Press Ctrl-C to stop an attached `./s/up` session. For a detached session:

```bash
./s/down
```

To inspect the running services:

```bash
docker compose logs -f web
```

Do not use a volume-removal command as routine troubleshooting: it can delete the local database. Keep any evidence you need before changing or rebuilding the environment.

## Port conflicts and further development

If port 8000 is already in use, choose another application port:

```bash
TURVA_WEB_PORT=8010 ./s/up -d
```

Other development port settings and the full workflow are in [DEVELOPMENT.md](https://github.com/turva-uk/turva/blob/main/DEVELOPMENT.md). The [technical overview](technical-overview.md) explains the application and storage boundaries.
