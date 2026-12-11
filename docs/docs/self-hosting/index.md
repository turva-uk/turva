# Self-hosting Turva

Self-hosting is a first-class way to run Turva. You run the open-source software on infrastructure you control and take responsibility for operating the instance, access, updates, backups and recovery.

**Production self-hosting documentation is being prepared.** This page is a starting point, not a complete installation guide. Turva is pre-release and not yet suitable for a real safety case an organisation will rely on. Use fictional data for evaluation; read the [current safety status](https://github.com/turva-uk/turva/blob/main/SAFETY.md).

## Try it locally

The [local development guide](../getting-started.md) explains how to run Turva for evaluation. The code is available on [GitHub](https://github.com/turva-uk/turva), under the [AGPL v3 licence](https://github.com/turva-uk/turva/blob/main/LICENSE).

A working development setup is not a production deployment. Do not expose the development server to the internet or use it to hold real safety evidence.

## Prepare for a deployment

The production guides are planned and incomplete:

- [Planning a deployment](planning-a-deployment.md): infrastructure, identity, HTTPS, email, updates and operational responsibilities.
- [Backup and recovery](backup-and-recovery.md): protecting both the evidence repositories and the database, and proving a restore.

The [technical overview](../technical-overview.md) explains the architecture. The [test deployment runbook](../test-deployment.md) documents Turva's own fictional-data test environment; it is not a supported production recipe.

## Prefer Turva to run it?

Turva-managed private instances are **coming soon Q1 2027, pricing TBA**. Individual and team accounts on Turva's managed instance are **coming Q2 2027, pricing TBA**. Email [sales@turva.org](mailto:sales@turva.org) to discuss either option. Neither is available to purchase yet.
