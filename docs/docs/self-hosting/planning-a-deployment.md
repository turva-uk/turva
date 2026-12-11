# Planning a deployment

**Guide planned, not yet complete.** This page records the topics the production self-hosting guide needs to cover. It is not an installation procedure or a statement of production readiness.

Turva remains pre-release. Do not use it for a real safety case an organisation will rely on; see the [current safety status](https://github.com/turva-uk/turva/blob/main/SAFETY.md).

## Decisions for the hosting team

- Infrastructure and persistent storage for the application, PostgreSQL and safety-file Git repositories.
- Domain names, HTTPS certificates and a private administrative access route.
- Outbound email for account verification and recovery.
- Responsibility for access administration, software updates and incident response.
- Monitoring and capacity limits, including document generation.
- Protected backups and a demonstrated recovery process for both repositories and database state.

Deployment does not establish clinical acceptance. An organisation still needs to decide whether the software and its operating arrangements are suitable for its intended use.

Continue with [backup and recovery](backup-and-recovery.md), [try Turva locally](../getting-started.md), or return to [self-hosting Turva](index.md).
