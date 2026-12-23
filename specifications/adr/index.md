# Architecture Decision Records

Durable decisions, with the reasoning that produced them, recorded so that the next person - or the next agent - does not have to reconstruct it or quietly reverse it.

One file per decision, numbered, never rewritten once accepted. A decision that turns out to be wrong gets a new ADR that supersedes the old one, and the old one stays.

- [0001: Use Django for the phase-one build](0001-use-django-for-phase-one.md) - Accepted, 2026-10-02
- [0002: A monolith, not an API-first platform](0002-monolith-over-api-first.md) - Superseded by 0003, 2026-11-10
- [0003: A React frontend over a Django REST Framework API](0003-react-frontend-over-drf.md) - Accepted, 2026-11-10
- [0004: Serialised safety-file saves with opened-version preconditions](0004-serialised-safety-file-saves.md) - Implemented for hazard and mitigation entry, 2026-11-11
- [0005: Controlled PDF exports from committed evidence](0005-controlled-pdf-exports.md) - Implemented as a draft text export, 2026-11-11; its narratives revised by 0017
- [0006: Named clinical safety teams intersected with live appointments](0006-named-file-teams-and-live-appointments.md) - Implemented for organisational CSO collaboration; two points superseded by 0015, 2026-11-13
- [0007: User- and organisation-supplied inference connections](0007-user-and-organisation-supplied-inference.md) - Accepted direction; implementation not started, 2026-11-15
- [0008: Kubernetes and Helm deployment](0008-kubernetes-and-helm-deployment.md) - Accepted; chart and MBPCC deployment are follow-up work, 2026-11-20
- [0009: Supplier originals are kept outside Git](0009-supplier-originals-outside-git.md) - Superseded by 0011, 2026-12-08
- [0010: The supplier's scores are shown for comparison](0010-supplier-scores-shown-for-comparison.md) - Accepted; implemented on the reading pages and the add-hazard form, 2026-12-07
- [0011: Supplier documents are kept in Git, with an NDA setting](0011-supplier-documents-in-git-and-the-nda-setting.md) - Accepted; implemented, 2026-12-08
- [0012: A supplier's PDF pages are shown in place, drawn sealed](0012-supplier-pdf-pages-shown-in-place.md) - Accepted; implemented on the reading pages, 2026-12-09
- [0013: Scan supplier uploads with ClamAV](0013-scan-supplier-uploads-with-clamav.md) - Accepted; implemented for uploads and downloads, 2026-12-14
- [0014: Safety documents are edited as formatted text, block by block](0014-documents-edited-as-formatted-text.md) - Accepted; implementation in progress, 2026-12-06
- [0015: Mitigation members are recorded in the clinical safety team](0015-mitigation-members.md) - Accepted; implementation in progress; where mitigations are recorded superseded by 0016, 2026-12-19
- [0016: Delegations are recorded in their own file](0016-delegations-in-their-own-file.md) - Accepted; implementation in progress, 2026-12-21
- [0017: Narratives are formatted in the PDF, as on their pages](0017-narratives-formatted-in-the-pdf.md) - Accepted; implemented, 2026-12-22
- [0018: Members submit evidence, and a CSO verifies or returns it](0018-member-evidence-and-cso-decisions.md) - Accepted; implementation in progress, 2026-12-22
- [0019: Workshops are recorded, with their details and minutes](0019-workshop-dates-are-recorded.md) - Accepted; implementation in progress, 2026-12-23

0002 and 0003 are a matched pair, and reading them together is more use than reading either alone: 0002 withdrew the API and named the condition under which it should come back, and 0003 is that condition being met. The constraint 0002 offered as reassurance - that an HTTP layer over the core cannot weaken the safety rules, because the core holds them - is the main design instruction in 0003.

## When to write one

Write an ADR when a choice is expensive to reverse, when it contradicts something already written down, or when the reasoning will not be obvious from the code six months later. Framework choices, storage architecture, and anything touching the audit trail qualify. Library choices usually do not.
