# ADR 0010: The supplier's scores are shown for comparison

- **Status**: Accepted; implemented on the reading pages and the add-hazard form
- **Date**: 2026-12-07
- **Decision-maker**: Mark Bailey, as CSO, recorded on [#248](https://github.com/turva-uk/turva/issues/248) and [#227](https://github.com/turva-uk/turva/issues/227)
- **Amends**: [supplier-input-storage.md](../supplier-input-storage.md), which said Turva never derives a risk level from supplier scores
- **Related**: TH-008 and TH-010 in [SAFETY.md](../../SAFETY.md), [ADR 0009](0009-supplier-originals-outside-git.md)

## Context

When Turva reads a supplier's hazard table, each row carries the supplier's own severity and likelihood, and often the supplier's own risk column. The accepted storage specification kept the supplier's scores in the extraction record, and said Turva would never work out a risk level from them, so that nothing a supplier scored could be mistaken for this deployment's assessment.

In use, a CSO checking a supplier's table wants to see at a glance which rows the supplier scored high, and how Turva's matrix would grade those scores. Hiding that makes the comparison harder, without making the local assessment any safer, because the local scores are always entered by the CSO.

## Decision

1. **Turva shows the supplier's severity, likelihood and risk as the supplier wrote them.** The supplier's own risk column is shown in the row's cells, unchanged.
2. **Turva also shows a risk level worked out from the supplier's severity and likelihood**, labelled "for comparison only". The server works it out with Turva's own matrix, through the same preview the hazard form uses, so the browser never computes a level (TH-008).
3. **The level is never stored and never entered.** It is not written to the extraction record, the review record or any hazard. A missing or unreadable score gives no level, and no score is assumed.
4. **The add-hazard form shows the supplier's scores read only, above the CSO's empty score boxes**, with the comparison level, when a supplier's row is added to the hazard log. The CSO compares while scoring, without leaving the form.
5. **The supplier's scores are never copied into a hazard.** A hazard's `initial` and `residual` scores are entered by the CSO, and the service refuses a promotion without them (rejected case 9). Updated 10 December 2026: the supplier's scores are still never copied, and a promotion still needs the CSO's own `initial` scores, but its `residual` may wait until this deployment's mitigations are in place, as layout rule 14 allows for any open hazard.

## Consequences

- A reader may take the comparison level as Turva's assessment of the hazard. The label, and the note beside it, say it is the supplier's scores graded by Turva's matrix, and not this deployment's assessment.
- The supplier's matrix may differ from Turva's, so the comparison level can disagree with the supplier's own risk column. Both are shown, so the CSO sees the disagreement rather than having it hidden.
- TH-010's residual risk now includes a CSO anchoring on the supplier's scores. The local assessment stays the CSO's own entry, and the comparison is labelled as the supplier's.

## Review triggers

Revisit if a CSO reports mistaking the comparison level for a local assessment, or if Turva ever stores a supplier level as a structured value.
