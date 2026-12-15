# ADR 0004: Serialised safety-file saves with opened-version preconditions

- **Status**: Implemented for phase-one hazard and mitigation entry
- **Date**: 2026-11-11
- **Related**: [ADR 0003](0003-react-frontend-over-drf.md), [safety-file layout](../safety-file-layout.md)

## Context

The hazard log is a committed generated page. Every hazard or mitigation save can change it, even when the individual artefacts differ. Concurrent requests can otherwise interleave identifier allocation, file writes, log generation and Git staging, producing lost updates or a commit attributed to the wrong person. Serialising only `git commit` is too late. A lock alone also cannot recognise an old form saved after another request has completed.

## Decision

Keep the committed generated-log contract. On the local Linux filesystem used by the funded deployment, `SafetyFileRepository.edit()` holds an exclusive advisory lock at `.git/turva.lock` for the entire operation. Its nested saves on the same repository instance retain that lock. Hazard and mitigation saves revalidate mutable domain objects before writing. New safety-file creation atomically reserves its directory before scaffolding.

The hazard- and mitigation-write services require the full HEAD read when the form opened. They check that precondition inside the lock, before allocating identifiers or writing. Any intervening commit in that safety file returns a conflict, even if it concerns a different artefact. The interface retains the stale draft and offers comparison in another tab; it never substitutes the new HEAD and retries automatically. Clinical judgements are not automatically merged.

Multi-read HTTP responses use a shared `snapshot()` lock and require a clean working tree, so the returned evidence and HEAD belong together. A dirty/staged tree blocks both these reads and new saves. Failed work is left for administrator inspection, not automatically reset or attributed to the next saver. Lock acquisition has a five-second bound and reports contention as retryable unavailability.

## Consequences and limits

- Each successful changed form save updates the artefact and generated log in one attributable commit. Unchanged saves do not add a commit. IDs and creation dates are not client-controlled. Hazard-entry forms preserve their links; mitigation forms can change the relationship, with both sides updated in the same commit.
- The whole safety file is the concurrency unit. A small CSO team may need to reopen a form after an unrelated hazard save; this is safer and more reversible than an implicit merge.
- A request may commit successfully and lose its response. The UI reports uncertainty, preserves the draft, and the original version precondition prevents a duplicate create or silent overwrite on retry.
- These are cooperating-process advisory locks, not NFS/distributed coordination or protection against administrators using Git/files directly. Low-level readers used for inspection remain available without a snapshot; callers presenting committed evidence must use one.
- There is no rollback transaction across the filesystem and Git. An interrupted/failed write can leave a dirty tree. Recovery requires inspection; no evidence is silently discarded. Read-only repositories also need write permission to the lock file.
- No on-disk safety-file schema changes. The lock is inside `.git`, not safety content.

## Evidence and review triggers

Storage tests cover parallel allocation/log regeneration, competing stale saves, shared readers, excluded writers across processes, nested locks, rejected read-to-write upgrades, mutable-object validation, staged/dirty refusal and preserved failed commits. API tests exercise real Git writes, ownership, CSRF, immutable fields, stale creates/edits and all 25 risk-preview cells. The demo walkthrough includes a two-tab conflict exercise.

Revisit before adding shared/network storage, multiple hosts, collaborative merges, or a requirement for per-artefact concurrency. Do not drop the committed generated log as an incidental implementation change: that would revise the on-disk contract and needs a separate decision.

## Amendment: forms reopen on the newer version (14 December 2026)

A hazard or mitigation form whose save is refused with a conflict no longer waits for a retry that can only be refused again. It fetches the newer version with `?since=` set to the version it opened, and the server says, from Git and for an editor only, which save last changed each field and each narrative part. The form reopens on the newer version with the draft carried over: a field only the other person changed takes their value and says who; a field both changed is shown both ways for the person to pick; the narrative's parts are settled as a document's are. Nothing is saved until the person saves again, against the newer version, so a further save in between reopens it again. The rule above still holds: Turva never substitutes a fresh version and retries on the person's behalf, and clinical judgements are never merged without the person seeing each difference. Where the newer version cannot be fetched or compared, the form keeps the draft and the opened version as before. A new record has nothing to reopen and is unchanged. Since 15 December 2026 an open edit form also checks every 60 seconds, and when the person returns to the tab, for a newer save of its record, and says so beside Save, with `useNewerVersionCheck()`, which the document page shares; it warns only, and changes nothing about the save. See #260 and `frontend/src/lib/safety/reopen.ts`.
