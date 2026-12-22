# Turva Development Roadmap

This roadmap lists remaining work, not completed features. Completed entries are removed; their implementation and assurance history remain in Git, [SAFETY.md](../SAFETY.md), the [ADRs](adr/) and the [demo walkthrough](../demo/README.md).

**It is much wider than the funded build.** [Phase One Scope](phase-one-scope.md) sets the delivery boundary; inclusion here does not expand it. The [Quill port decisions](quill-port.md) define the remaining agreed workflows. Formal two-stage sign-off, public publishing, OCR and AI remain outside that port.

Legend: [ ] not started, [~] partially implemented with work remaining. Every task has a stable `R<number>` code. Keep codes when moving or editing tasks; never renumber or reuse them. R1-R9 are completed and retired. Consolidated duplicate entries have one code, not several competing copies.

**Overnight coding is assigned through human-approved GitHub issues, not this roadmap.** Follow [the overnight policy](nightly.md); roadmap items can only become proposals when its empty-queue conditions are met.

GitHub is a focused queue for team discussion and explicitly approved overnight slices, not a mirror of every roadmap item. Straightforward daytime work does not need an issue merely to repeat this file. Keep issue descriptions short, state dependencies and link the corresponding stable codes here; avoid unnecessary comments, mentions and notifications. The [live Ready queue](https://github.com/turva-uk/turva/issues?q=is%3Aissue%20is%3Aopen%20label%3Astatus%3Aready) is authoritative for overnight approval, not a copied status list in this document.

## Active delivery queue

- [x] **R10 - Safety document reading and authoring.** Controlled read-only views of the four committed documents are delivered, with visible resource omissions and an escaped-source fallback for unrepresented formatting. Authoring is delivered for the overview, the clinical risk management plan and the safety case report, never the generated hazard log: formatted text edited part by part, with locked parts kept exactly, unlocking for the rest, and loud refusal of any save Turva cannot prove right, as [ADR 0014](adr/0014-documents-edited-as-formatted-text.md) decides, with explicit whole-document saves against the opened version and drafts kept on every failure. The same server-side proof for hazard and mitigation narratives is [#260](https://github.com/turva-uk/turva/issues/260), and formal sign-off is R106. GitHub [#54](https://github.com/turva-uk/turva/issues/54), [#55](https://github.com/turva-uk/turva/issues/55).
- [ ] **R11 - Supplier onboarding and local assessment.** Immutable DOCX/text-PDF sources, versioned provenance, persistent extraction candidates including unreadable content, reasoned exclusions and CSO-confirmed local assessments. Supplier scores remain separate; never guess scores or silently omit rows. GitHub [#56](https://github.com/turva-uk/turva/issues/56) is a documentation-only storage-contract proposal, not upload implementation or schema acceptance; approve that contract and implement source storage before [#57](https://github.com/turva-uk/turva/issues/57) and [#58](https://github.com/turva-uk/turva/issues/58).
- [ ] **R12 - Guided deployment workflow.** Versioned, upstream-cited guidance and mechanical progress, distinguishable from clinical judgement and never approval/compliance. Workshops remain reminder-only. GitHub [#59](https://github.com/turva-uk/turva/issues/59).
- [ ] **R13 - Mitigation members.** A CSO gives a mitigation to an existing member of the organisation, who returns implementation evidence for a CSO to verify or return, with attributable Git provenance and immediate revocation. Someone from outside joins the organisation as a member first, through an ordinary organisation invitation. The role was called "delegate" until 18 December 2026. Start with text/references, not new attachments. GitHub [#60](https://github.com/turva-uk/turva/issues/60), [#61](https://github.com/turva-uk/turva/issues/61). Evidence submission and the CSO's decision follow [ADR 0018](adr/0018-member-evidence-and-cso-decisions.md).
- [ ] **R14 - Scheduled reminders and end-to-end acceptance.** Weekly digests/snoozing after 30/14/14-day thresholds, console-mail exercises and complete supplier-to-DCB0160 journeys, including permissions and failure states. Real supplier-specimen validation and production gates remain explicit. GitHub [#62](https://github.com/turva-uk/turva/issues/62), [#63](https://github.com/turva-uk/turva/issues/63).

## Risk presentation and matrix assurance

- [x] **R15 - Exact NHS England risk colours.** Take the exact RGB values and corresponding hex codes from the agreed official NHSE clinical risk matrix source, recording its URL, version, page/table, checksum, reuse terms and colour-space interpretation. Do not eyeball screenshots or substitute brand/Mantine colours. Share the palette across initial/residual risk displays and any coloured exports; retain numeric/text labels and test contrast and all 25 cell mappings. R17 is decided, so this is no longer blocked. Done on 14 December 2026: each risk badge takes its level's exact Table 9 fill with dark text, and levels 4 and 5 carry a go-live border; exports carry risk levels as text, so they need no colours. On 15 December 2026 the exact NHS colours became a choice rather than the default: the `RISK_COLOURS` setting draws a colour-blind friendly set unless a deployment sets `RISK_COLOURS=nhs`. The same day, the go-live border was removed from levels 4 and 5 in both sets. See [TH-008](../SAFETY.md#planned-risk-presentation-and-source-review).
- [ ] **R16 - Optional visual hazard risk matrix.** Evaluate an accessible 5-by-5 likelihood-versus-severity view showing exactly where the hazard's initial and residual assessments lie, including when they occupy the same cell. Use the R15 colours, canonical server-provided cells, clear axes/legend and equivalent text; verify keyboard, narrow-screen, zoom and print use. Position markers from recorded severity/likelihood, never a second scoring formula or a new risk-entry control. Depends on R17.
- [x] **R17 - Clinical review of the adopted risk matrix.** Have a CSO confirm the chosen matrix, scales, acceptability criteria and source against all 25 cells. Resolve differences from the published example explicitly, with independent source-derived test vectors and a recorded decision about any correction and its effect on existing evidence/exports. Do not silently regrade historical assessments or treat current tests as clinical validation. Discussion: GitHub [#65](https://github.com/turva-uk/turva/issues/65); not bot implementation approval for R15/R16. Decided on 14 December 2026: a Clinical Safety Officer kept Turva's matrix, one level stricter than Table 9 in five cells, so nothing was regraded; tests hold all 25 cells to the decision and to Table 9, and new safety files print the matrix. Reversed on 21 December 2026, when a Clinical Safety Officer adopted Table 9 exactly after [#334](https://github.com/turva-uk/turva/issues/334) traced the five cells to an error. See [TH-008](../SAFETY.md#planned-risk-presentation-and-source-review).

Source checked on 15 November 2026: [DCB0160 implementation guidance v4.2, 2 May 2018](https://digital.nhs.uk/binaries/content/assets/website-assets/data-and-information/information-standards/standards-and-collections/dcb0160/0160252018impguid.pdf#page=35), Table 9, page 35. Section 4.4, page 33, says its classifications are illustrative and the organisation must document its chosen criteria. Turva's current lookup differs from that example at L2/S3, L3/S2, L3/S4, L3/S5 and L4/S3; see [TH-008](../SAFETY.md#planned-risk-presentation-and-source-review). The existing 1-5 lookup is not simple arithmetic multiplication of likelihood and severity. This roadmap update changes neither scoring nor rendering. On 21 December 2026 a Clinical Safety Officer adopted Table 9 exactly, after [#334](https://github.com/turva-uk/turva/issues/334) traced the difference to an error (TH-008 in [SAFETY.md](../SAFETY.md)).

## Wider backlog

The remaining sections preserve longer-term and assurance work. They are not an ordered implementation queue or a promise that every item is funded.

### Application and access

- [ ] **R18 - Rate limiting.** Cover login, password reset and other abuse-prone endpoints without weakening generic account-recovery responses.
- [ ] **R19 - Error tracking.** Evaluate and configure an error-reporting service such as Sentry with appropriate data minimisation. Correlate technical events with user-initiated problem reports in R167-R169 without making reporting depend on telemetry or creating a GitHub issue for each event.
- [ ] **R20 - Retire the interim Django interface.** Remove templates/routes only after React covers their workflows, including production routing and failure states.
- [ ] **R21 - Accessibility audit.** Check WCAG 2.2 AA with keyboard-only and screen-reader use, including risk information and form failures.
- [~] **R22 - Remaining responsive and zoom coverage.** Finish interim and new screens beyond the delivered responsive tables; inspect phone/tablet/desktop and zoom states.
- [ ] **R23 - Edit safety-file information.** Update project metadata and narrative through attributable, opened-version saves, keeping the database index rebuildable.
- [ ] **R24 - Safety-file archival.** Archive without deleting safety evidence or losing its history; consolidate the former project-archival duplicates here.
- [ ] **R25 - Explicit ownership and organisation transfer.** Define reviewed transfer workflows distinct from changing a named team; never infer access from names, ancestry or prior ownership.
- [ ] **R26 - Organisation profile and settings.** Add editing beyond the delivered operator provisioning, memberships, invitations and CSO appointments.
- [ ] **R27 - Hazard categorisation.** Define useful categories and their validation/search behaviour without altering the canonical risk assessment.
- [ ] **R28 - Mitigation effectiveness over time.** Track review of control effectiveness beyond the existing status and implementation-evidence fields.

### Safety-file storage and document generation

- [ ] **R29 - Evidence-derived safety-case summaries.** Generate summary figures and residual-risk statements from canonical hazard data rather than unverified prose; do not present incomplete evidence as a complete safety argument.
- [ ] **R30 - Artefact version comparison.** Show a readable diff between two recorded versions while preserving rename-following history.
- [ ] **R31 - Safety-repository backups.** Automate backups of the Git system of record and exercise restoration, with appropriate retention and access controls.
- [ ] **R32 - Operational database backups.** Back up and restore users, sessions, membership, appointment and invitation state as well as the rebuildable index; restored Git teams must not recreate live grants.
- [ ] **R33 - Storage and processing quotas.** Bound repository/upload/cache growth and aggregate import/export resource use beyond the existing per-render limits.
- [ ] **R34 - Safety-file branches for major changes.** Define the clinical review and provenance model before exposing repository branch management.
- [ ] **R35 - Reviewed conflict resolution.** Add explicit comparison/resolution workflows beyond the current stale-save refusal and retained drafts; never automatically merge clinical judgements.
- [ ] **R36 - Safety-file release tags.** Identify reviewed evidence snapshots without rewriting history or implying that a tag itself is clinical approval.

### Templates and placeholders

- [ ] **R37 - DCB0129 manufacture template.** Provide the correct manufacturer document set rather than scaffolding it from the deployment template.
- [~] **R38 - Expanded creation-time placeholders.** Extend validated placeholder/common-field population beyond current defaults; templates scaffold once and must not silently re-render historical evidence.
- [ ] **R39 - Context-aware template suggestions.** Keep suggestions distinct from clinical judgement; any AI path remains subject to the separate AI gates below.
- [ ] **R40 - Reusable template library.** Cover additional safety cases, hazards, risk assessments and mitigations beyond the existing DCB0160 scaffold.
- [ ] **R41 - Template import/export.** Preserve provenance, check reuse terms and validate imported structure.
- [ ] **R42 - Custom template authoring.** Support reviewed custom templates without allowing repository configuration or hooks into the controlled export pipeline.

### Reports and exports

- [ ] **R43 - Hazard-log CSV/Excel export.** Export canonical hazards, assessments and links without creating independently editable risk levels.
- [ ] **R44 - Additional controlled document formats.** Start with DOCX, retaining the PDF pipeline's explicit scope, source-version identity and visible unsupported-content failures.
- [ ] **R45 - Community Zensical PDF exporter.** Evaluate extracting the controlled exporter as a reusable plugin; this is separate from Turva's delivered draft PDF download.
- [ ] **R46 - Audit-trail report/export.** Derive reports from attributable Git history rather than introducing a second authoritative evidence audit table.
- [ ] **R47 - Risk-profile reports.** Summarise initial and residual assessments beyond the current hazard log, using canonical derived levels.
- [ ] **R48 - Compliance evidence reports.** Link DCB0129/DCB0160 and other relevant criteria to recorded evidence; reports are not certification or automated clinical approval.

### User experience

- [ ] **R49 - Dashboard widgets.** Prioritise frequent clinical-safety work rather than generic dashboard cards.
- [ ] **R50 - Activity feed.** Present attributable changes with appropriate file visibility checks.
- [ ] **R51 - In-app activity notifications.** Separate them from the agreed email-reminder workflow and avoid disclosure across file boundaries.
- [ ] **R52 - Quick actions.** Define useful shortcuts without bypassing deliberate saves or opened-version checks.
- [ ] **R53 - Search across authorised evidence.** Add dashboard/full-text search beyond filtering one loaded hazard log; enforce current access on results.
- [ ] **R54 - User onboarding.** Guide new users through setup without implying that completing onboarding establishes CSO competence.
- [ ] **R55 - Contextual interface help.** Provide control-level help, tooltips and guides, distinct from the clinical process guidance in R12.
- [ ] **R56 - User-configurable comfort themes.** Check every colour pairing and preserve the agreed risk palette, labels and readability across themes.
- [~] **R57 - Application dark-mode rollout.** Shared components have tested light/dark catalogue states, and since the view port plan's first phase every application page renders with the shared theme and stylesheets. The pages are still moving onto the shared components one group at a time, and the app has no colour scheme switch yet. Integrate and inspect the actual workflows before claiming application-wide dark-mode support.
- [~] **R58 - Contrast and motion preferences.** Reduced-motion CSS is present. Complete contrast-preference support and verify the delivered application paths, rather than treating catalogue coverage as an application audit.
- [ ] **R59 - Primary-action colour decision.** Review whether brand yellow with dark text should identify the primary action; record the hierarchy decision and contrast evidence.

### In-app problem reporting

Discussed on 7 December 2026. Many private user reports should feed one investigated problem and, where engineering work is warranted, one sanitised GitHub issue. Users need neither GitHub accounts nor proof that their experience is novel. This is wider-backlog work, not an expansion of the funded scope or approval for overnight implementation. It is distinct from clinical incident management in R108/R109 and automatic error tracking in R19.

- [ ] **R167 - Report a problem without losing work.** Provide a persistent "Report a problem" action and an entry beside unexpected errors. Open a short, keyboard-accessible form without leaving the page, cancelling a save or disturbing an unsaved clinical draft. Ask what the person was trying to do and what happened instead, with optional detail; prefill only safe action/error references and show exactly which technical information will be sent. Acknowledge a durably received report with a private reference; preserve the report on failed or uncertain delivery and reuse a submission key across double-clicks/retries. Provide a documented fallback if the application or sign-in is unavailable, without silently transmitting elsewhere. First delivery with R168 needs no AI, telemetry service, attachments or session replay. Exercise narrow-screen/zoom use, retained drafts, failed/offline sends and lost acknowledgements with fictional data.
- [ ] **R168 - Private triage, escalation and shared updates.** Keep individual reports in an access-controlled operational inbox, separate from clinical evidence and safety-file Git writes. Let an authorised maintainer request clarification, manually group reports under one problem, split mistaken groups without losing originals, and link to or deliberately create one reviewed, sanitised GitHub issue. Define triage authority separately from organisation administration/file-team authority, along with report visibility, retention and notification consent. Give each reporter only their own correspondence and explicitly shareable problem/workaround/status summaries; never expose other reporters, organisations or private evidence through matches, counts or notifications. Support one resolution update to affected subscribers and routine maintainer digests rather than a notification per occurrence. Before enabling reporting, name the owners and monitored escalation routes for suspected evidence loss, incorrect risk results and unauthorised access, consistent with [SECURITY.md](../SECURITY.md); do not imply an emergency response service or rank safety concerns by report volume. First delivery is R167 plus this manual triage workflow.
- [ ] **R169 - Known-problem suggestions and duplicate grouping.** Build on R167/R168 with at most a few relevant, disclosure-reviewed known-problem summaries, "This happened to me" and an always-available "My problem is different" path. Record another private occurrence rather than another engineering issue. Start with simple text search and deterministic error-code/normalised-exception/action/route-template matching; keep release/browser context as diagnostic dimensions and review reports after a claimed fix as possible regressions. Correlate R19 events when available, but keep reporting usable without that service. Human triage must be able to correct every grouping; no match may silently discard a report, suppress safety escalation or automatically publish it. Test false matches, regressions, concurrent linking, repeated submissions and cross-organisation disclosure. AI-assisted matching or summarisation is a separate later evaluation under the existing optional-AI/data-handling gates, never a reporting prerequisite or permission to send report text to a model automatically.

Privacy is a release gate for all three items: collect only allowlisted release, route-template, coarse browser, error-code and correlation-reference diagnostics, with a visible preview. Do not automatically collect safety-case content, supplier documents, organisation/file identifiers, raw URLs/query strings, credentials, request bodies, screenshots or session recordings. Any later attachments need explicit preview/removal, access and retention controls, and separately reviewed redaction; a warning alone is not a data-minimisation control. Support reports must not become the sole record of clinical safety decisions. Review the threat/hazard implications before implementation is enabled; this roadmap records no delivered controls or accepted safety risk.

### Browser-local dictation

Dictation must keep audio and transcripts on the device, following [the local-inference privacy principle](llm-strategy.md#privacy-and-confidentiality). It does not introduce workshop hosting or recording.

- [ ] **R60 - Evaluate browser-local speech recognition.** Review `parakeet.js` or an equivalent maintained, suitably licensed ONNX Runtime Web/WebGPU implementation.
- [ ] **R61 - Dictation controls for long text.** Cover hazard descriptions, mitigation rationale and safety-case narrative, with explicit listening state and a visible stop control; never listen silently.
- [ ] **R62 - Typing fallback.** Keep typing as the baseline when WebGPU, the model or microphone access is unavailable.
- [ ] **R63 - Target-device dictation validation.** Check NHS-device/browser support and the acceptability of the one-time model download before shipping.

### Engineering quality and testing

- [~] **R64 - Complete Python type coverage.** Strict checking covers storage and its annotated tests ([#117](https://github.com/turva-uk/turva/issues/117)), demo, `manage.py` and Python tooling ([#129](https://github.com/turva-uk/turva/issues/129)-[#131](https://github.com/turva-uk/turva/issues/131)). The [Django assessment and decision](app-typing-plan.md) records #118's 42 non-strict diagnostics, mostly annotation/stub mismatches rather than confirmed production defects. Application-wide and whole-repository enforcement (#132) are deferred in favour of delivery, not scheduled as the next stage. No existing strictness is relaxed.
- [ ] **R65 - Docstring linting.** Adopt useful, enforceable documentation checks rather than an untested configuration.
- [ ] **R66 - Complexity analysis.** Measure and address risky complexity without imposing arbitrary rewrites.
- [ ] **R67 - Conventional-commit enforcement.** Add commit-message checking to the established commit convention.
- [ ] **R68 - Branch-name validation.** Validate the relevant branch conventions, including issue-number/title slugs for overnight work.
- [ ] **R69 - Pending-migration startup guard.** Fail visibly when the application schema is behind; do not silently run destructive production migrations.
- [ ] **R70 - CI coverage floors.** Enforce statement/branch coverage for risk, permission and audit paths, with the required complete coverage on safety-critical logic.
- [~] **R71 - Remaining unit and API integration coverage.** Identify and cover actual gaps beyond the delivered suites, rather than retaining blanket tasks for models/endpoints already tested.
- [ ] **R72 - Performance and capacity tests.** Measure representative files, imports, exports and concurrent use before making production-capacity claims.
- [ ] **R73 - Security regression coverage.** Audit and test remaining boundary gaps in input validation, ORM usage, escaping, CSRF and access controls; the existing baseline protections are not unimplemented features.
- [ ] **R74 - Browser compatibility tests.** Exercise supported browser/device combinations and visible fallbacks.
- [~] **R75 - Application accessibility regression coverage.** Storybook light/dark interactions, WCAG 2.2 AA checks and gate canaries already run in CI. Extend coverage to complete application journeys; retain the separate human keyboard/screen-reader audit in R21.

### Documentation

- [ ] **R76 - OpenAPI documentation.** Publish and exercise the SPA API schema and its authentication/CSRF/error contracts.
- [ ] **R77 - User guide.** Cover delivered clinical-safety workflows and their limits.
- [ ] **R78 - Administrator guide.** Distinguish organisation administration, evidence authority and operational recovery.
- [~] **R79 - Complete the developer guide.** Build on the existing README, development notes, scripts and demo exercises rather than duplicating setup instructions. Clean-checkout validation remains assigned work in GitHub [#7](https://github.com/turva-uk/turva/issues/7), not an unclaimed overnight task.
- [ ] **R80 - Deployment guide.** Document production configuration, migrations, backups, restoration and safe updates.
- [ ] **R81 - Security architecture and operations documentation.** Extend beyond the existing vulnerability-disclosure policy.
- [ ] **R82 - Standards-to-evidence mapping.** Map applicable DCB0129/DCB0160 controls to implementation, tests and clinical review evidence.

### Production deployment and operations

- [ ] **R83 - Production deployment configuration.** Complete React/static routing, Gunicorn/Caddy operation, persistent storage and deployment settings for the scoped single-VPS design.
- [ ] **R84 - Disaster recovery plan.** Rehearse repository and operational-database restoration together, including failure-closed access recovery.
- [ ] **R166 - Privileged safety-file recovery and missing-link repair.** Provide supported recovery for external edits, interrupted saves and inconsistent links such as a hazard referencing an absent mitigation. Preserve and checksum the original working files, staged/untracked changes and committed version in access-controlled storage before an explicit resolution; show a reviewable diff and record the acting identity, reason and result without rewriting Git history. An explicitly authorised platform operator may restore technical consistency; accepting externally changed clinical evidence additionally requires a currently authorised file CSO. Organisation administrator status alone grants neither power. Recheck current authority, opened versions, repository locking, evidence validation, generated hazard log and index consistency before reopening the file; never silently discard content, remove a missing link, revive grants or attribute unknown edits to the next saver. Cover failed/interrupted recovery and stale/concurrent attempts with storage/service/browser tests. Broken Git metadata, committed out-of-band edits and mismatched authority need explicit refusal/escalation, not a promise that dirty-tree detection covers them. The current UI warns and blocks where appropriate but has no repair action. Agreed during the 5 December 2026 walkthrough; this is separate implementation work, not delivered by the UI stack. See ADR 0004/0006 and R78/R84.
- [ ] **R85 - Performance monitoring.** Monitor application and import/export latency without disclosing private evidence.
- [ ] **R86 - Uptime monitoring.** Monitor availability using the existing database-aware health endpoint.
- [ ] **R87 - Database monitoring.** Detect capacity, connection and backup problems.
- [ ] **R88 - Security monitoring.** Define actionable alerts, data minimisation and response ownership.
- [ ] **R89 - Security audit.** Independently review the deployed design and safety-relevant boundaries.
- [ ] **R90 - Authorised penetration testing.** Define targets and permission explicitly; use isolated, fictional data unless separately authorised.
- [ ] **R91 - Content Security Policy.** Define, exercise and deploy a policy compatible with the actual React/Django delivery paths.
- [ ] **R92 - Production security-header verification.** Check the complete Django, React/static and Caddy response paths beyond the existing Django production defaults.

### Clinical governance and assurance

- [ ] **R93 - DCB0129 alignment review.** Review Turva's own manufacturer-side evidence and residual gaps with the responsible clinical safety owner.
- [ ] **R94 - DCB0160 workflow review.** Independently review the deployment workflow and generated evidence; successful software tests are not clinical acceptance.
- [ ] **R95 - GDPR review.** Cover account and organisation information, retention and access even though Turva does not process patient data.
- [ ] **R96 - ISO 13485 considerations.** Establish applicability and any quality-management implications before claiming alignment.
- [ ] **R97 - ISO 14971 considerations.** Review applicable risk-management requirements and their relationship to the clinical-safety process.
- [ ] **R98 - Complete regulatory and safety-governance records.** Resolve the named clinical-safety-owner and dated medical-device-applicability decisions identified in SAFETY.md.
- [ ] **R99 - Internal audit process.** Define repeatable checks and attributable evidence of findings and follow-up.
- [ ] **R100 - External audit preparation.** Assemble reviewable evidence and unresolved questions without presenting draft assessments as accepted.
- [ ] **R101 - Certification documentation.** Establish any applicable certification route and its evidence requirements; do not assume every standard listed here requires certification.
- [ ] **R102 - Wider clinical risk management system records.** Define process, governance and training-requirement tracking beyond the existing creation-time plan scaffold.
- [ ] **R165 - Professional-registration assurance policy.** Resolve what assurance Turva may claim beyond self-declaration, who checks which evidence and how expiry, identity changes and withdrawal affect the claim. Keep verified email, recorded/checked registration, organisational appointment and named-file authority distinct; do not confer competence or restore access through badges. Current unverified wording remains until an independently reviewed change. Discussion: GitHub [#3](https://github.com/turva-uk/turva/issues/3), protecting TH-009; no automated verification commitment is added to the funded port.

## Deferred capabilities

These retain the wider product direction, not permission to expand the current build. Each needs a separately reviewed scope and, where relevant, a new hazard analysis or architecture decision.

### Public information website

- [ ] **R164 - Separate public SaaS information site.** Agree the boundary, content ownership and maintenance of a separate static information site for the commercial service, including any landing, pricing, privacy, team/company and demo pages. Self-hosted Turva must open into its working application, not commercial marketing. Preserve the existing design contributions; no deployment, publication or pricing commitment is implied. Scope discussion: GitHub [#6](https://github.com/turva-uk/turva/issues/6), outside the funded workflow and not Ready for implementation.

### Publishing, roles and formal review

- [ ] **R103 - Explicit public/private publishing controls.** Keep private drafts as the default and make publication a deliberate governance decision.
- [ ] **R104 - Community/public safety-file browsing.** Add the missing interface only after publication and access policies are agreed.
- [ ] **R105 - Additional reviewer/read-only roles.** Extend beyond current named CSOs and planned mitigation members with explicit grants, not organisation/parent inheritance.
- [ ] **R106 - Formal review and sign-off workflow.** Cover review requests/comments, named approvers and version-bound sign-off; formal two-stage approval remains deferred. The sign-off service must refuse while any open hazard has no residual assessment, naming each one, as layout rule 14 and the proposed sign-off panel do: an unassessed hazard counts as the highest risk.
- [ ] **R107 - Conditional and multi-level approvals.** Define conditions, escalation and approval chains separately from the initial sign-off workflow.

### Incidents and collaboration

- [ ] **R108 - Clinical safety incident records.** Support incident reporting and links to the relevant hazards and evidence.
- [ ] **R109 - Incident investigation and closure.** Record investigation, decisions and justified closure without erasing the original incident.
- [ ] **R110 - Hazard discussions and mentions.** Add comments and mentions with attributable history and current visibility checks.
- [ ] **R111 - Team discussion threads.** Establish a concrete safety-workflow need before adding general chat functionality.
- [ ] **R112 - Real-time collaborative editing.** Define concurrency and explicit clinical conflict handling beyond the delivered serialised team saves.

### AI access

AI remains outside the current port, but its access design must support inference supplied by the user or the owning organisation, not just a personal API key. Personal, organisation and explicitly delegated unit/team settings must accommodate provider-supported credentials, OAuth and API-enabled subscriptions, including local/on-premises inference. No provider is architecturally excluded; actual integrations need a supported interface, policy checks and validation. See [the AI connection and settings strategy](llm-strategy.md) and [ADR 0007](adr/0007-user-and-organisation-supplied-inference.md). This changes the former profile-only assumption, not the clinical review gates or the funded delivery commitment.

AI use is optional and initiated by the user. Ordinary editing and saving must work without AI, credentials or an available model; configuring a connection does not enable automatic inference on page load, typing or save.

- [ ] **R113 - Personal API-key connections.** Provide profile-level BYOK as one supported connection scope, not a prerequisite when an authorised organisation connection is available. Use the shared scoped settings, credential lifecycle and provider contracts below.
- [ ] **R114 - Visible AI data flow.** Show the effective connection, credential/billing owner, provider, endpoint/location, model and exactly what information is sent; expose no secrets and never silently change the destination.
- [ ] **R115 - AI-assistance provenance and review.** Keep outputs as proposals until explicit human review and opened-version save; record available provider/model identity and source version in Git with the acting user's attribution, never credentials or a model-authored clinical decision.
- [ ] **R116 - User-driven MCP interface.** Evaluate access from a trusted external client under the [house-style MCP constraints](https://github.com/pacharanero/house-style/blob/main/mcp.md).
- [ ] **R117 - Turva-hosted inference.** Consider a separately scoped paid service later; it is not phase one or a default/fallback for user- and organisation-supplied inference.
- [ ] **R155 - Scoped AI connection settings.** Support personal and owning-organisation connections, explicitly delegated organisation-unit/team availability and narrower safety-file/project bindings. Define who manages versus uses each connection, defaults/overrides and billing ownership; do not infer permission inheritance or evidence access from the credential's owner. Resolve the scope/policy contract with R160 in GitHub [#66](https://github.com/turva-uk/turva/issues/66) before implementation.
- [ ] **R156 - Provider authentication and subscription connections.** Accommodate API keys, supported OAuth flows, token refresh/revocation and provider-supported cloud/service credentials. Connect subscriptions only through officially supported third-party API access; a chat subscription or copied consumer-session token is not assumed to grant API rights.
- [ ] **R157 - Secure credential lifecycle.** Keep secrets encrypted in protected operational storage, with write-only/masked settings, expiry, rotation, disconnection and audited management/use permissions. Keep keys and tokens out of Git, browser storage, prompts, exports and logs; enforce current connection-use authority and revocation.
- [ ] **R158 - Extensible inference-provider adapters.** Support native provider APIs, compatible gateways, custom endpoints and custom model/deployment identifiers through a capability-based contract, not a closed vendor/model list or an assumption that every API is OpenAI-compatible. Discover capabilities where supported and show unsupported combinations explicitly.
- [ ] **R159 - Local and organisation-hosted models.** Support approved user-/organisation-operated inference endpoints and hardware. Define whether local means the Turva host, an organisation network or a user's device, with reviewed connectivity, authentication and request-forgery protections; do not expose local services publicly or fall back to cloud inference automatically.
- [ ] **R160 - Effective connection selection and organisation policy.** Make scope/default/override resolution explicit and subordinate personal choices to the owning organisation's provider, data-residency and spending rules. Show who pays, apply quotas/timeouts and stop on unavailable credentials, denied endpoints or exhausted allowance instead of silently switching owner, provider or model. Scope/policy discussion: GitHub [#66](https://github.com/turva-uk/turva/issues/66), not approval to implement deferred AI.
- [ ] **R161 - Task-specific model recommendations.** Maintain dated, evidence-backed recommendations by task and capability, considering quality, privacy, cost, context limits, licence, latency and local hardware. Recommendations are optional guidance, not a hard-coded model restriction, clinical approval or a guarantee of output quality.
- [ ] **R162 - AI connection conformance and safety acceptance.** Test provider/authentication/scope combinations, secret redaction, OAuth callbacks/refresh, revocation, cross-organisation isolation, local endpoint restrictions, quotas and visible partial failures with fictional fixtures. Independently review the threat/hazard model before enabling clinical-safety assistance; accepted content still uses the existing Git, risk and conflict controls.
- [ ] **R163 - Optional inline AI wording assistance.** Offer an explicit "AI" action beside eligible narrative fields, proposing wording with red deletions/green additions and accessible non-colour cues. Preserve the original and provide accept/reject/edit/undo before a separate explicit Save. Keep normal editing independent of AI; prevent late/stale responses overwriting newer drafts or bypassing opened-version checks. See [the wording-review contract](llm-strategy.md#optional-inline-wording-assistance).

### Analytics and integrations

- [ ] **R118 - Risk trend analysis.** Compare attributable assessments over time without storing a second risk calculation.
- [ ] **R119 - Hazard pattern recognition.** Treat patterns as reviewable suggestions, not accepted safety evidence.
- [ ] **R120 - Predictive risk analytics research.** Review intended-purpose and safety implications first; predictions must not replace the canonical derived risk level or clinical judgement.
- [ ] **R121 - Cross-project insights.** Define authorised aggregation and prevent disclosure across file boundaries.
- [ ] **R122 - Benchmarking.** Establish appropriate, reviewable comparisons rather than implying that a peer score establishes safety.
- [ ] **R123 - Customer delivery-pipeline integration.** Link external CI/CD activity to safety evidence; Turva's own CI is already implemented.
- [ ] **R124 - Hazard-to-code traceability.** Link recorded hazards and decisions to relevant code changes.
- [ ] **R125 - File-change review triggers.** Surface changes needing hazard review without inventing new clinical judgements automatically.
- [ ] **R126 - External issue-tracker integration.** Evaluate GitHub/Jira adapters without turning development issues into the authoritative hazard store.
- [ ] **R127 - External version-control integration.** Define forge/adaptor workflows beyond Turva's native local Git storage.
- [ ] **R128 - Slack/Teams notifications.** Keep messages minimal and respect current evidence access.
- [ ] **R129 - Webhooks.** Define event scope, authentication, retry behaviour and disclosure limits.
- [ ] **R130 - Stable third-party HTTP API.** Build for a named funded consumer, with versioning/deprecation obligations distinct from the existing SPA API.

### Discovery and data management

- [ ] **R131 - Public safety-case search.** Depends on the publishing and browsing policies, not merely a permissive database queryset.
- [ ] **R132 - Cross-file hazard reuse/import.** Preserve source correspondence and require local review; reused content grants no inherited access or accepted local assessment.
- [ ] **R133 - Hazard recommendations.** Keep recommendations separate from accepted hazards and subject to any applicable AI gates.
- [ ] **R134 - Similar-hazard detection.** Define comparison and visibility rules, including private-file isolation.
- [ ] **R135 - Data-retention policies.** Reconcile evidence preservation, operational personal data and applicable retention obligations.
- [ ] **R136 - Compliance/portability data exports.** Cover authorised data exports beyond the document and evidence reports above.
- [ ] **R137 - De-identification for shared safety evidence.** Review accountability and provenance before producing a shareable derivative; this is not patient-data processing or silent rewriting of the source audit trail.
- [ ] **R138 - Bulk operations.** Preserve explicit authority, opened versions, attributable commits and visible partial failures.

### Extensibility and regional support

- [ ] **R139 - Plugin system.** Define a reviewed extension boundary without executing arbitrary safety-repository plugins/hooks.
- [ ] **R140 - Custom safety artefact types.** Define schema, validation, audit and migration contracts.
- [ ] **R141 - Custom workflow definitions.** Version definitions and separate mechanical progress from clinical decisions.
- [ ] **R142 - Custom report templates.** Retain controlled source scope, safe rendering and traceability to evidence versions.
- [ ] **R143 - Multi-language support.** Plan translation and accessible interface behaviour.
- [ ] **R144 - Localised risk matrices.** Require explicit clinical governance, versioning and compatibility decisions; never introduce freely editable risk levels.
- [ ] **R145 - Regional compliance variations.** Cite reviewed regional requirements without making unsupported compliance claims.
- [ ] **R146 - Wider delegated-authority tracking.** Define authority beyond the current named-team model and the mitigation members in R13.
- [ ] **R147 - Mechanical compliance checks.** Make evidence gaps visible without claiming automated certification or clinical approval.
- [ ] **R148 - Policy enforcement engine.** Establish a concrete requirement and preserve the existing shared service/storage safety boundaries.

### Scaling and additional import formats

- [ ] **R149 - Kubernetes deployment.** Adopted for the MBPCC deployment by [ADR 0008](adr/0008-kubernetes-and-helm-deployment.md), inside phase one with one writer and one volume. The Helm chart and the storage, rollout and backup controls in #141 and #142 are the remaining work.
- [ ] **R150 - High availability.** Define evidence durability, operational recovery and shared-storage constraints before promising availability. ADR 0008 keeps this out: a single replica is deliberate.
- [ ] **R151 - Load balancing.** Depends on an agreed multi-instance storage and authorisation model.
- [ ] **R152 - Multi-host evidence concurrency.** Revisit the local-filesystem lock contract before introducing shared/network storage or distributed writers.
- [ ] **R153 - OCR for scanned supplier documents.** Start only when a real specimen justifies it; retain unreadable candidates, provenance and explicit review rather than silently dropping content.
- [ ] **R154 - Existing hazard-log import.** Scope CSV/spreadsheet ingestion separately from supplier DOCX/PDF onboarding, preserving originals, provenance and explicit review of local assessments.

## Maintenance notes

The 15 November 2026 reconciliation removed completed entries, including previously unchecked organisation/mitigation work, controlled PDFs, container/dependency pinning, baseline security protections, logging and health checks. Duplicate future entries are consolidated above. Obsolete authoritative SQL evidence-table tasks and implicit permission inheritance were retired because they contradict [the architecture](architecture-principles.md) and [ADR 0006](adr/0006-named-file-teams-and-live-appointments.md), not because those designs should be implemented later.

The same day's issue review retained the existing public-site and professional-assurance discussions as R164/R165, rather than dropping them or pretending verification had shipped. Existing issue descriptions now separate prerequisites, proposal-only work and implementation; completed authentication/identity linkage and superseded badge/CSE/alternative-store briefs are closed without deleting their history. Only two new discussion issues were needed: the matrix-source decision (#65) and AI connection policy (#66). Other backlog entries deliberately remain roadmap-only.

The 19 November 2026 PR review distinguishes the delivered shared component catalogue, storage typing, host script tests and hook/test-scope gates from remaining application rollout and clinical acceptance. Shared Markdown/editor components do not complete R10 authoring, and tested catalogue themes do not establish application-wide accessibility. No runtime risk matrix, authority rule or safety evidence changes in this documentation update.

**Last reconciled:** 19 November 2026; R166 added after the 5 December walkthrough and R167-R169 after the 7 December problem-reporting discussion. **Next milestone:** R10 - document reading and authoring. **Next unused code:** R170. Append new codes without renumbering; remove completed entries without recycling their codes.
