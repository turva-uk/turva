# Backup and recovery

**Guide planned, not yet complete.** Backup commands, retention policy, consistency checks and a tested restore procedure still need to be documented and validated. Do not treat this page as backup assurance.

## Protect both kinds of storage

Clinical safety evidence lives in each safety file's **Git repository**, not only in PostgreSQL. Backing up the database alone does not protect the evidence.

The database also holds operational information, including accounts and current access identities, that cannot all be rebuilt from the evidence repositories. Backing up Git alone is not enough either. The [technical overview](../technical-overview.md) explains the separation.

## What the completed guide must demonstrate

- Consistent, protected copies of the evidence repositories and database, with recovery material kept away from the live host.
- A documented policy for retention, encryption, access and required secrets.
- Restoration into an isolated environment, checking evidence versions and current access rather than assuming copied team records grant permission.
- A repeatable restore drill with an attributable result and clearly stated recovery limits.

Infrastructure configuration, a cloud snapshot or a successful backup command is not by itself proof that the evidence can be recovered.

Return to [planning a deployment](planning-a-deployment.md) or [self-hosting Turva](index.md).
