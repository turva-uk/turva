# Turva documentation

Turva manages clinical safety evidence for healthcare IT systems. These guides explain the software, how to evaluate it and the work still needed before a production deployment.

**Pre-release, under development.** Turva is not yet suitable for a real safety case an organisation will rely on. Read the [current safety status](https://github.com/turva-uk/turva/blob/main/SAFETY.md) before evaluating it. Use fictional data only.

## Run Turva yourself

- [Self-hosting Turva](self-hosting/index.md): the first-class option for running your own instance, with the current documentation status.
- [Try Turva locally](getting-started.md): a development setup for exploring the software.
- [Planning a deployment](self-hosting/planning-a-deployment.md): the production guidance being prepared and the decisions a hosting team needs to make.
- [Backup and recovery](self-hosting/backup-and-recovery.md): why both the Git repositories and database need protected backups.

## Understand the software

- [Technical overview](technical-overview.md): architecture, storage and the application stack.
- [Accessibility](accessibility.md): the standards Turva meets, and how the risk colours were chosen to stay apart under colour blindness.
- [Storage-layer code reference](code/safety-file/index.md): the framework-independent evidence layer.
- [The funded build scope](https://github.com/turva-uk/turva/blob/main/specifications/phase-one-scope.md): what is being built and what remains planned.

## Maintain Turva's own services

These are project-maintainer runbooks, not a general production installation guide:

- [Test deployment](test-deployment.md): the fictional-data test instance.
- [GitHub settings](github-settings.md): reviewed repository administration through Terraform.
- [Public website](public-website.md): the GitHub Pages and DNS configuration for this site.
- [Writing a guide](writing-a-guide.md): adding a guide to the app, and citing NHS England in it.

For the hosting options and planned launch dates, return to the [Turva homepage](index.md). Hosting enquiries go to [sales@turva.org](mailto:sales@turva.org).
