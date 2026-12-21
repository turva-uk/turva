# ADR 0015: Mitigation members are recorded in the clinical safety team

- **Status**: Accepted; implementation in progress under [#60](https://github.com/turva-uk/turva/issues/60). Where a member's mitigations are recorded is superseded by [ADR 0016](0016-delegations-in-their-own-file.md)
- **Date**: 2026-12-19
- **Decision-maker**: Mark, in [the mitigation members plan](../../plans/2026-12-18-mitigation-members-plan.md)
- **Supersedes**: two points of [ADR 0006](0006-named-file-teams-and-live-appointments.md): that `.turva/team.yaml` records only CSOs, and that a clinical safety team grant is not used for R13. It also replaces the delegate line of [the port decisions](../quill-port.md), which said invitations are scoped to a mitigation. That document records the port and is left as it is; this ADR replaces that one line
- **Related**: [ADR 0004](0004-serialised-safety-file-saves.md), [#61](https://github.com/turva-uk/turva/issues/61), [#330](https://github.com/turva-uk/turva/issues/330)

## Context

R13 lets someone who is not one of a file's Clinical Safety Officers (CSOs) work on one of its mitigations: a practice manager, say, or a supplier's engineer. The specs first called that person a "delegate", a word left over from a time when a CSO handed work over together with authority. The role carries no authority on the file, so it is now called a **member**: the organisation's standard user, beside administrator and CSO.

Three things were already settled when this was decided.

- **Organisation invitations exist.** ADR 0006's invitations are single-use, expire after seven days, need the same verified email, store only a token hash and can be revoked. A second invitation system, scoped to one mitigation, would repeat all of that.
- **The clinical safety team record holds only CSOs.** `.turva/team.yaml` names one accountable CSO and any CSO collaborators, each with a CSO appointment, and everyone in it can read and edit the whole file.
- **A responsible person comes from the team.** [#330](https://github.com/turva-uk/turva/issues/330) decided that a hazard's or mitigation's responsible person is chosen from the people named on the file in Git and still appointed.

The question was where a member's grant lives. A database table would hold an access decision that the repositories could not rebuild. A separate file in `.turva/` would split the people who can touch the safety case across two records. The governance case decided it: one record that shows everyone who may review or change the safety case lets anyone checking the file see every person with access, at what level, and who gave it, in one Git history.

## Decision

- **A member first.** Only an active member of the file's organisation can be given a mitigation. An administrator invites them, as ADR 0006 already allows. Giving a mitigation never invites anyone, so it cannot create an account or a membership.
- **One team record.** A grant is an entry in a new `members` list in `.turva/team.yaml`, beside `accountable` and `collaborators`: the member's user and membership identities, the membership's tenure, name and email, and the IDs of the mitigations they hold. The Git commit records who gave it and when. Each person appears once in the record, in the list for their role on the file. A CSO who is not named on this file can be listed under `members`, and then reaches only those mitigations.
- **Two access paths.** Every whole-file check reads only `accountable` and `collaborators`. A member's access comes only from a separate check that reads `members`, so adding someone to `members` can never give them the whole file. ADR 0006's intent, that a member never gets the whole file, still holds.
- **Live intersection.** Access needs the grant and the same active membership and tenure it names. When a membership ends, access ends. Rejoining reactivates the same membership but starts a new tenure, a UUID renewed each time the membership starts, which the old grant does not match, so an old grant never comes back. This is ADR 0006's rule for CSOs, whose appointment ID is renewed the same way, applied to members.
- **What a member reads and writes.** At first, only the mitigations they were given, read only: not the hazards they control, not the rest of the file, not the team, never CSO authority and nothing inherited from organisation administration. Their one write, submitting implementation evidence, comes with [#61](https://github.com/turva-uk/turva/issues/61), together with the CSO's verify or return.
- **Who gives and who takes back.** Any CSO on the file's team, accountable or collaborator, can give a mitigation and take it back. Collaborators may change only the `members` list; the CSOs on the team are still changed only by the accountable CSO and administrators. An administrator who is not a CSO on the team cannot give a mitigation but can take one back, which only narrows access.
- **Several members can hold one mitigation**, each given and taken back separately.
- **The responsible person stays a CSO.** A member is never a hazard's or mitigation's responsible person, so #330's choices come from `accountable` and `collaborators` only.
- **Naming someone as a CSO on the team removes their `members` entry in the same commit**, since the whole file covers their mitigations. A collaborator whose CSO appointment ends loses the whole file at once and is never treated as a member; keeping a mitigation needs a team save that moves them to `members`.
- **Lock order.** Giving and taking back use the shared access services and keep ADR 0006's order: the file row, the organisation row, the acting user's row, then the repository lock.
- **Taking back works at once.** The next request is refused. The private API already sends `Cache-Control: private, no-store`, so a browser keeps no copy to show afterwards.
- **An ordinary member sees only themselves and the administrators** on the organisation's page. Administrators and CSOs keep the full list. Without this, someone from outside who joins as a member would see every member's email address.
- **The PDF lists everyone who touched the safety case**: the team at its source version, members included with the mitigations they held, and every person who has made a commit to the file up to that version. Both are labelled as recorded history, not current access.

## Not decided here

- **Evidence submission and verification** are [#61](https://github.com/turva-uk/turva/issues/61). Reminders are [#62](https://github.com/turva-uk/turva/issues/62). Uploads stay deferred.
- **Mirroring role changes into Git automatically**, such as a membership ending or a CSO appointment being withdrawn, is planned separately. Until then, the live intersection keeps access right whenever the team record lags behind the database, and the Clinical safety team page shows anyone who no longer matches.

## Consequences

- **TH-006 gains its first controls**: the separate access path, the live intersection and the narrow first read. The hazard stays open until they are delivered and reviewed.
- **The team record's format changes.** `members` becomes a required list in `.turva/team.yaml`. There are no live safety files, so no schema version or upgrade is needed; local demo and test files are recreated.
- **Anyone reviewing a safety file reads one record** for every person who may review or change it, and the PDF carries the same list.
