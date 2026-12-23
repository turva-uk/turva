# ADR 0018: Members submit evidence, and a CSO verifies or returns it

- **Status**: Accepted; implementation in progress under [#61](https://github.com/turva-uk/turva/issues/61)
- **Date**: 2026-12-22
- **Decision-maker**: Mark, as Clinical Safety Officer, in [the member evidence plan](../../plans/2026-12-22-member-evidence-plan.md)
- **Supersedes**: nothing. [ADR 0015](0015-mitigation-members.md) already says a member's one write, submitting evidence, comes with #61.
- **Related**: [ADR 0004](0004-serialised-safety-file-saves.md), [ADR 0006](0006-named-file-teams-and-live-appointments.md), [ADR 0016](0016-delegations-in-their-own-file.md), [#62](https://github.com/turva-uk/turva/issues/62), [#386](https://github.com/turva-uk/turva/issues/386)

## Context

A CSO on a file's team can delegate one mitigation to a member of the organisation, who can then read that mitigation and nothing else (ADRs 0015 and 0016). The member cannot yet do what they were asked: say what they did and show it. Without that, the evidence reaches the CSO by email and is copied in by hand, so it sits outside the audit trail and nobody can tell what the member actually sent.

Three things must stay true while the member gains a write. A member must never reach anything beyond their mitigation (TH-006). A submission or a decision must never change a hazard's risk (TH-008). And a CSO's verification must not read as Turva testing a control or approving deployment (TH-001, TH-011).

## Decision

- **The member's one write.** A member with an active delegation of a mitigation, a live membership and the same tenure may submit evidence for that mitigation. Nothing else in the file is written by a member, and a submission never changes the mitigation itself.
- **A submission is text and references.** A required evidence statement and any number of one-line references, such as a document name, a ticket number or a web address. Both are shown as typed, never as formatted text, and a web address is plain text, never a link. Uploads stay deferred.
- **Submissions get their own file.** `.turva/evidence.yaml` holds every submission, each naming the delegation it was sent under, the person as they were, the version they opened and when they sent it. `.turva/delegation.yaml` stays the record of who was given what, and its rule that a delegation is never changed except to record its removal is unchanged.
- **A newer submission replaces a waiting one.** A member may send a corrected submission while their last one waits. The waiting one is kept, marked replaced, naming the one that replaced it. A CSO decides only the latest waiting submission under a delegation, so they never verify a version the member has already replaced.
- **Any CSO on the team decides.** The accountable CSO and every CSO collaborator with a live appointment, the people who can delegate, may verify or return a submission. An administrator who is not a CSO on the team cannot, and nor can a member. Returning needs a reason.
- **Verifying changes the mitigation, never a hazard.** In the same commit as the decision, the mitigation's status becomes `verified` and its `evidence` becomes the submitted statement, followed by its references, replacing any earlier statement, which stays in Git history and in the PDF's list of submissions. A `withdrawn` mitigation cannot be verified, since withdrawing is the CSO's decision that the control is no longer used. No hazard is changed: its severity, likelihood and risk level stay as they are, and a reassessment is a CSO's separate judgement on the hazard's own form.
- **Submission is not verification.** A submission is a claim for a CSO to check. Verification is a CSO's recorded judgement that the evidence shows the mitigation is in place, not Turva testing the control or approving deployment.
- **Attributable and append-only.** Each submission is one commit by the member, and each decision one commit by the CSO, with an explicit author. Nothing in the record is deleted or rewritten, except that a waiting submission later gains its decision or is marked replaced, once.
- **Access is checked again at every write.** Each write takes ADR 0006's locks in order (the file row, the organisation row, the acting user's row, then the repository lock) and checks the actor's access inside them, so a delegation removed after the page was opened refuses the send.
- **The opened version.** A member submits against the version they opened, and a CSO decides against the version they opened, inside `repository.edit(expected_head=...)`, as ADR 0004 requires. A stale version is refused, never retried against a fresh HEAD, and the person's draft is kept.
- **Members working on one mitigation see every submission on it.** Each member with an active delegation of the mitigation sees every submission on it, with who sent it, by name and email, and its decision, so people working on one control can see what has already been sent and why it came back. They still see nothing else in the file.
- **A waiting submission outlives the sender's access.** When a member's access is removed, or they leave, their waiting submission stays and a CSO can still decide it, since it was sent while they had access. The CSO's page says the member no longer has access.

## Consequences

- **The layout gains `.turva/evidence.yaml`.** A file with no submissions has none. There are no live safety files, so no schema version or upgrade is needed.
- **The member's page gains a form and the submissions on their mitigation.** A returned submission shows the CSO's reason there only. The member's inbox row says "Give evidence again", without the reason.
- **The CSO's mitigation page gains the submissions, with Verify and Return**, and each member's evidence on a mitigation is one row in each team CSO's one inbox list, beside their other rows: "Verify evidence" while its latest submission waits, then its outcome. Evidence sent again shows against the same row, as a mitigation given again does in its member's list (decided in the walk through, 24 December 2026). A row is to do until the safety file records it done, and opening it changes nothing. The files to read are found through a database index that is rebuilt from the file and grants nothing.
- **The PDF lists every submission and decision** as recorded history.
- **Not in this ADR**: email about a decision, which can follow [#386](https://github.com/turva-uk/turva/issues/386)'s pattern, and reminders, which are [#62](https://github.com/turva-uk/turva/issues/62).
