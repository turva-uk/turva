# ADR 0019: Workshops are recorded, with their details and minutes

- **Status**: Accepted; implementation in progress under [#62](https://github.com/turva-uk/turva/issues/62)
- **Date**: 2026-12-23
- **Decision-maker**: Mark, as Clinical Safety Officer, in [the workshop reminders plan](../../plans/2026-12-23-workshop-reminders-plan.md)
- **Supersedes**: the "no dates" part of the workshop line of [the port decisions](../quill-port.md), which said workshops are reminder-only, with no dates, attendees or notes recorded. That document records the port and is left as it is; this ADR replaces that part of the line
- **Related**: [ADR 0004](0004-serialised-safety-file-saves.md), [ADR 0008](0008-kubernetes-and-helm-deployment.md), [the funded scope](../phase-one-scope.md)

## Context

The clinical safety workshop is where hazards are found, by people in a room or on a call. The funded scope says Turva does not host or record workshops: its part is to know when one is due and to email the CSO to arrange one. The customer's delivery goal names the same thing, that a CSO can "receive workshop reminders".

A reminder needs something to stop it. Without a record, the only ways to quieten it are a snooze or a "handled" mark kept in the database, which claim nothing. But a DCB0160 submission is usually expected to show how its hazards were identified, which the scope left as its open question 5. A date held, recorded by the accountable CSO, both stops the reminder and answers that question, at the cost of one small record of evidence.

The implementation guidance for DCB0129 and DCB0160, in the same words in section 4.3 of each, says more: "Details of the hazard workshop, including date, attendees and minutes should be recorded in the Clinical Risk Management File and documented in the Clinical Safety Case Report." A list of dates alone met the reminder's need, but not that, and read as bare on the page. So, on the same day, the record was widened to take a workshop's title, reason and attendees, and minutes written after it.

## Decision

A safety file records the day each workshop was held, and optionally the day the next is due by, in `.turva/workshops.yaml`, as [the layout](../safety-file-layout.md) sets out.

- **The day held, and optional details.** Each workshop may also give a title and who attended, by name. The person recording chooses attendees from the organisation's members, or chooses Other and types any other names, since a supplier's staff may attend. The record can also hold the reason it was held, from a short list or in words, but the form does not ask for it, and no page shows it: the person recording found it one field too many. Nothing else of a workshop is recorded, and never a recording. Turva still hosts and schedules nothing. The hazards a workshop finds arrive in the hazard log as any hazard does.
- **Minutes are a document.** Each workshop's minutes are Markdown in `.turva/workshop-minutes/<number>.md`, written when the workshop is recorded, in the same commit, or afterwards on the workshop's own page. Unlike the record, they can be changed: their history is the file's Git history, as a document's is. Anyone who may edit the file writes them, through the same `can_edit` check as its documents, and saves them part by part with the opened version, as a document is saved. They are outside `docs/`, so they are not a page of the file's site.
- **The accountable CSO records it**, or the owner of a file without a team. They are the person the reminder goes to. Anyone who can read the file can read the dates, and anyone else gets the same 404 as for the file.
- **It is evidence, so it is in Git.** Each workshop recorded is one commit attributed to the person who recorded it, with the opened version (`expected_head`), as every safety file save is (ADR 0004).
- **It only appends.** A recorded workshop is never changed or removed. A wrong one, its day, title, reason or attendees, is put right by recording another, and the latest recorded is the one that counts. Validation refuses a history where an earlier entry changed or went. A workshop's number is its place in that order, which never changes, so its minutes stay with it.
- **What it decides.** With none recorded, Turva reminds 30 days after the file's first commit. With the latest giving a day the next is due by, Turva reminds from the day after it. With the latest giving no such day, Turva sends no more workshop reminders until another is recorded. Each run of reminders repeats weekly.
- **How far ahead.** The day the next is due by is after the day held and no more than 2 years after it, counted by the calendar, so a workshop held on 29 February is due by 28 February at the latest. A mistyped year, such as 2062 for 2026, would otherwise stop the reminders for decades. The API and the form check it, as they check that a workshop has been held; the storage layer does not, so an entry already committed with a longer gap stays readable.
- **Sends are not evidence.** Who was emailed and when is kept in the database, in `app/reminders`, like `DelegationSeen`. Losing it means a reminder might be sent again, never that evidence is lost. The sending command only reads safety files, so ADR 0008's single writer is unchanged.
- **In the PDF.** Since 24 December 2026 the PDF export carries a "Clinical safety workshops" appendix, revising [ADR 0005](0005-controlled-pdf-exports.md): every workshop at the exported version, newest held first, with the day held, the next due by, its title and attendees, who recorded it and when, and its minutes, drawn as [ADR 0017](0017-narratives-formatted-in-the-pdf.md) draws a narrative. The minutes stay out of the file's site and its Documents list.

## Consequences

- A safety file can show when its workshops were held, why, who attended and what was said, which a DCB0160 submission can point to.
- Minutes are free text, so a person could type patient data into them, as into a hazard. The editor says "Do not enter patient data", and an administrator removes any that got in as `docs/docs/supplier-originals.md` sets out for any safety file content.
- A recorded date is a claim by the CSO that a workshop happened. Turva does not check it, and the page and email never say a workshop is overdue by any standard or that anything has been checked (TH-011).
- Every reminder rechecks the person's live access before it is sent, so an email never reaches someone who has lost it (TH-005).
- The candidate and stalled mitigation reminders, the weekly digest and snoozing in #62 are left for later work. The reminder record's `kind` leaves room for them.
