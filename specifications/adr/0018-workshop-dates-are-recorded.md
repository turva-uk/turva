# ADR 0018: Workshop dates are recorded

- **Status**: Accepted; implementation in progress under [#62](https://github.com/turva-uk/turva/issues/62)
- **Date**: 2026-12-23
- **Decision-maker**: Mark, as Clinical Safety Officer, in [the workshop reminders plan](../../plans/2026-12-23-workshop-reminders-plan.md)
- **Supersedes**: the "no dates" part of the workshop line of [the port decisions](../quill-port.md), which said workshops are reminder-only, with no dates, attendees or notes recorded. That document records the port and is left as it is; this ADR replaces that part of the line
- **Related**: [ADR 0004](0004-serialised-safety-file-saves.md), [ADR 0008](0008-kubernetes-and-helm-deployment.md), [the funded scope](../phase-one-scope.md)

## Context

The clinical safety workshop is where hazards are found, by people in a room or on a call. The funded scope says Turva does not host or record workshops: its part is to know when one is due and to email the CSO to arrange one. The customer's delivery goal names the same thing, that a CSO can "receive workshop reminders".

A reminder needs something to stop it. Without a record, the only ways to quieten it are a snooze or a "handled" mark kept in the database, which claim nothing. But a DCB0160 submission is usually expected to show how its hazards were identified, which the scope left as its open question 5. A date held, recorded by the accountable CSO, both stops the reminder and answers that question, at the cost of one small record of evidence.

## Decision

A safety file records the day each workshop was held, and optionally the day the next is due by, in `.turva/workshops.yaml`, as [the layout](../safety-file-layout.md) sets out.

- **Only dates.** No attendees, notes, agenda or recording. Turva still hosts, schedules and records nothing else of a workshop. The hazards a workshop finds arrive in the hazard log as any hazard does.
- **The accountable CSO records it**, or the owner of a file without a team. They are the person the reminder goes to. Anyone who can read the file can read the dates, and anyone else gets the same 404 as for the file.
- **It is evidence, so it is in Git.** Each workshop recorded is one commit attributed to the person who recorded it, with the opened version (`expected_head`), as every safety file save is (ADR 0004).
- **It only appends.** A recorded workshop is never changed or removed. A wrong one is put right by recording another, and the latest recorded is the one that counts. Validation refuses a history where an earlier entry changed or went.
- **What it decides.** With none recorded, Turva reminds 30 days after the file's first commit. With the latest giving a day the next is due by, Turva reminds from the day after it. With the latest giving no such day, Turva sends no more workshop reminders until another is recorded. Each run of reminders repeats weekly.
- **Sends are not evidence.** Who was emailed and when is kept in the database, in `app/reminders`, like `DelegationSeen`. Losing it means a reminder might be sent again, never that evidence is lost. The sending command only reads safety files, so ADR 0008's single writer is unchanged.
- **Not in the PDF yet.** The dates show on the safety file's page. The PDF export is unchanged.

## Consequences

- A safety file can show when its workshops were held, which a DCB0160 submission can point to.
- A recorded date is a claim by the CSO that a workshop happened. Turva does not check it, and the page and email never say a workshop is overdue by any standard or that anything has been checked (TH-011).
- Every reminder rechecks the person's live access before it is sent, so an email never reaches someone who has lost it (TH-005).
- The candidate and stalled mitigation reminders, the weekly digest and snoozing in #62 are left for later work. The reminder record's `kind` leaves room for them.
