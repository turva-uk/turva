# ADR 0016: Delegations are recorded in their own file

- **Status**: Accepted; implementation in progress under [#60](https://github.com/turva-uk/turva/issues/60)
- **Date**: 2026-12-21
- **Decision-maker**: Mark, as Clinical Safety Officer, in [the mitigation members plan](../../plans/2026-12-18-mitigation-members-plan.md)
- **Supersedes**: the part of [ADR 0015](0015-mitigation-members.md) that records the mitigations a member holds in `.turva/team.yaml`
- **Related**: [ADR 0006](0006-named-file-teams-and-live-appointments.md), [#366](https://github.com/turva-uk/turva/issues/366)

## Context

ADR 0015 put each member's mitigations in the team record, under `members`, as a list of IDs. Walking through the first build showed three problems with that.

- **Each delegation overwrote the team's reason.** The team record has one `reason`, which says why the team was formed. Delegating a mitigation, and taking it back, saved the delegation ask there, so the team's own reason was lost from the current record.
- **The ask was not kept per person.** Nothing recorded what each person was asked to do, except old versions of that one field in Git history.
- **Taking access back left no trace in the record.** The ID came off the member's list, so the current record showed only who has access, not who had it. The Clinical Safety Officer wants both shown, for governance.

The team record is the high-level record of who is on the file's team. Which mitigation each person was delegated, with what ask, and when it ended, is a different record that grows with every delegation.

## Decision

- **`.turva/team.yaml` keeps the people.** `accountable`, `collaborators` and `members` stay. A member's entry says who they are, with their membership and tenure, and no longer lists mitigations.
- **`.turva/delegation.yaml` keeps the links.** Each delegation links one person to one mitigation. It records the person as they were, the delegation ask, who delegated it and when, and, once access is removed, who removed it, when and why. A delegation names a person, not a role, so a CSO could be linked the same way later.
- **A removed delegation stays.** Removing access fills in its removal and keeps it, so the record shows everyone who has or had access to a mitigation. Delegating to the same person again adds a new delegation. One person holds at most one active delegation of a mitigation. The mitigation's page shows each person's latest delegation only; the file and the PDF keep every one.
- **A delegation never changes the team's `reason`.** Why access was removed is kept with the removal and in the commit message.
- **A first delegation adds the person to `members`**, in the same commit as the delegation. A member stays in `members` when every delegation they hold is removed, until someone removes them from the team explicitly, which is left for later work.
- **Access needs both records and the live membership.** A member reaches a mitigation only through an active delegation of it, for someone listed under `members`, whose membership and tenure match the delegation and are still current. ADR 0015's other rules stand: two access paths, the live intersection, who may delegate and who may remove access, and the lock order.
- **Leaving the organisation removes access in the record too.** When an administrator removes someone from the organisation, Turva marks each of their active delegations removed, with the reason "Left the organisation.", as a commit by the administrator in each safety file, so someone who rejoins must be delegated again. It locks the files' rows before the organisation's, as every file write does, and opens every file for writing before changing any. If one cannot be written, the membership stays. If a write fails after others succeeded, history is not rewritten: each file already written gets a further commit giving the delegations back as new ones, and the administrator is told which file failed and why. Decided by the Clinical Safety Officer in the debrief of 21 December 2026.
- **A database index of delegations is rebuilt from the file** and grants nothing on its own. It only lets the inbox find a person's delegations without opening every file. Each one is confirmed against the file before it is shown.
- **Whether a member has opened a delegation is not evidence.** It is a `DelegationSeen` row in the database, keyed on the person and the delegation's own ID, and it is the one delegation table not rebuilt from Git, because it records what a person has read, not anything about the safety case. `reindex_safety_files` leaves it alone, and it has no link to the index, which is rebuilt on every save. Losing it only makes every delegation show as new again. A delegation made again after access was removed has a new ID, so it is new again. Decided for issue #385, 22 December 2026. The table was dropped on 24 December 2026, once nothing read it: a delegation's inbox row is to do until its member sends evidence, whatever they open ([ADR 0018](0018-member-evidence-and-cso-decisions.md)).

## Consequences

- **The layout gains `.turva/delegation.yaml`.** A file that has never delegated has none. There are no live safety files, so no schema version or upgrade is needed; local demo and test files are recreated.
- **The Delegation table, the Clinical safety team page and the PDF** show each delegation with its ask and whether access is active, removed, ended by leaving the organisation, or ended by being named a CSO on the file, which the Delegation table badges "Promoted" in a neutral colour. Only an active delegation offers to remove access.
- **The team's reason means one thing again**: why the team was formed or last changed.
