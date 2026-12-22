# First delegation action card plan

On a mitigation's page, the Delegation section is a table of the people working on the mitigation. When nobody has ever been given the mitigation, the table is empty: it says "Not delegated yet." with a small icon button in its bar, the one way to delegate. Delegating is the next step for a mitigation nobody is working on, and Turva's other lists, such as a hazard's linked mitigations, already offer their first item as an action card in place of the empty table. Issue #365 asks for the same here. It waited for two pull requests, #353 (the table's `emptyAction`) and #361 (mitigation members), which have both merged.

This plan gives the Delegation table an `ActionCard` as its `emptyAction`, shown only to a Clinical Safety Officer (CSO) on the file's team, who may delegate. Its button opens the delegation form the icon button opens today. When nobody else in the organisation can be offered the mitigation, both ways in open a small pop-up saying so, in place of a form with nothing to choose. Who may delegate does not change, so TH-006, "a third party reads or alters safety content they should not", is not touched, and `SAFETY.md` needs no change.

## Open questions

- [x] **When there is nobody to offer, should the card's button be disabled, with a reason beneath it?** - `ActionCard` takes `disabled` and `disabledReason`, so the card could say why. The recommendation was no: the icon button opens the form today whatever the choices, and the form's member field says "Nobody else to offer". The answer is to treat both ways in, the card's button and the icon button, the same way, in this plan. Answered in `/g`, 22 December 2026.
- [x] **How does the icon button say nobody can be offered?** - It stays enabled, and pressing it opens a pop-up saying so, in place of the delegation form. A disabled button cannot take keyboard focus, so a tooltip on it could not give everyone the reason. Answered in `/g`, 22 December 2026.
- [x] **Does the card's button do the same?** - Yes: it stays enabled and opens the same pop-up, so the two ways in never behave differently. This replaces the first answer's "disabled". Answered in `/g`, 22 December 2026.
- [x] **What does the pop-up hold?** - A title, "Nobody to delegate to", the reason, "Nobody else in the organisation can be delegated this mitigation. An administrator can invite someone to join the organisation.", and one **Close** button. No link to the organisation page. Answered in `/g`, 22 December 2026.

## Phase 1: the first delegation as an action card

- [x] Pass the Delegation `DataTable` an `emptyAction` when `canGive`, in `frontend/src/components/safety/AssignMitigationForm.tsx`. The card is an ordinary `ActionCard`, at its normal width, not `fullWidth`, as the hazard page's first-mitigation card is: icon `IconUserPlus`, the icon the bar's button uses and already registered in `frontend/src/components/icons/appIcons.ts`; title "Not delegated yet"; subtitle "Delegate this mitigation to a member of the organisation."; button **Delegate to a member**, with an `onClick` that calls `setDelegating(true)`, so it opens the same `FormModal`. The `onClick` matters: without one, `ActionCardButton` draws a link, not a button. The button's name matches the icon button's `aria-label`, so the page tests that press **Delegate to a member** (`member-workflow.test.tsx`, `mitigation-members.test.tsx`) find it either way, and need no change.

  `DataTable` returns the card in place of the whole table, its bar included, so the icon button goes while the card shows and comes back with the first row. There are not two ways to do one thing. When `canGive` is false, `emptyAction` is left out and the empty table keeps its "Not delegated yet." message. In practice the page draws the section for such a reader only when there are delegations (`MitigationDetailPage.tsx`, `data.can_give || data.delegations.length > 0`), but the component stays correct on its own.

  The table lists each person's latest delegation, removed ones included, so the card shows only for a mitigation that has never been delegated. One whose only delegation was removed keeps its table, with the "Removed" row, because that row is the record of who had access.

- [x] When nobody else can be offered, open a pop-up in place of the delegation form, in the same file. `choices` comes from `member_choices` in `app/api/member_lists.py`: the organisation's active, verified members, less the CSOs on the file's team and anyone already holding an active delegation of this mitigation. When it is empty, the delegation form would open with nothing to choose. So one handler serves both ways in, the card's button and the icon button: with `choices` empty it opens the pop-up, otherwise the form. Both buttons stay enabled, because a disabled button cannot take keyboard focus and could not tell everyone why.

  The pop-up is a Mantine `Modal` in this component, laid out as `FormModal` shows how a send went, so it reads as the same dialog: its heading is "Delegate MIT-001", the name the form's dialog has, then a `StatusLine` titled "Nobody to delegate to" with the text "Nobody else in the organisation can be delegated this mitigation. An administrator can invite someone to join the organisation.", then one **Close** button in a `ButtonPair`. It follows the rule for messages in a modal: no `StateMessage` or other large message card. `StatusLine` had only `success` and `warning`, and nothing has gone wrong here, so it gains an `info` variant, with Tabler's `IconInfoCircle` in `statusColours.info.fg`, registered in `frontend/src/components/icons/appIcons.ts`, which had no info icon. `StatusLine.test.tsx` checks each variant draws its own icon, and a new `Info` story shows it. No link to the organisation page, as decided. Closing returns the focus to the button that opened it, as Mantine's `Modal` does. The dialog is built here, not as a new shared component, because nothing else needs it yet; if a second page does, that page's plan moves it into `frontend/src/components`.

  The list is read with the page, so it is the same list the form would have shown. A member who joins after the page was read is offered once the page is read again, as today.

- [x] Update the component's doc comment, which says "An action card in its place waits for the table's `emptyAction` (#365)": it now says that with nobody ever delegated, a CSO on the team sees an action card in the table's place, and anyone else sees the empty table. Add a bullet for the pop-up: with nobody else to offer, either button says so rather than opening an empty form.

- [x] Tests, in `frontend/src/components/safety/AssignMitigationForm.test.tsx`. Change "says when nobody is working on it, and still offers to delegate it" into: with no delegations and `canGive`, the card shows its title and subtitle, there is no table and no icon button, and pressing **Delegate to a member** opens the modal. Add: with no delegations and `canGive` false, the empty table shows "Not delegated yet." and there is no card and no button; with one removed delegation, the table shows the "Removed" row and no card; with `choices` empty, the card's button and, with a delegation in the table, the icon button each open the "Nobody to delegate to" pop-up with its text and no delegation form, and **Close** shuts it and puts the focus back on the button. Name each changed test in the pull request.

- [x] Stories, in `frontend/src/components/safety/AssignMitigationForm.stories.tsx`. `NobodyYet` now shows the card. Add `NobodyYetReadOnly`, with no delegations and `canGive` false, showing the empty table, and `NobodyToOffer`, with no delegations and no `choices`, whose play function presses **Delegate to a member** and shows the pop-up. Run the file's Storybook accessibility tests in `storybook-light` and `storybook-dark`. Ran on 22 December 2026: `npx vitest run --project storybook-light --project storybook-dark src/components/safety/AssignMitigationForm.stories.tsx src/components/message-cards/StatusLine.stories.tsx src/components/icons` (12 files, 54 tests), all passing.

- [x] Run `npx vitest run --project unit src/components/safety/AssignMitigationForm.test.tsx src/pages/mitigation-members.test.tsx src/pages/member-workflow.test.tsx src/pages/mitigation-writes.test.tsx`, from `frontend/`. `MitigationDetailPage.tsx` has no test file of its own: those three page tests are where it is tested. Ran on 22 December 2026: `npx vitest run --project unit src/components/safety/AssignMitigationForm.test.tsx src/components/message-cards/StatusLine.test.tsx` (2 files, 24 tests), then `npx vitest run --project unit src/pages/mitigation-members.test.tsx src/pages/member-workflow.test.tsx src/pages/mitigation-writes.test.tsx src/components/icons src/components/message-cards src/components/form-modal` (13 files, 168 tests), and `npm run typecheck`, all passing. The page tests needed no change.

- [x] Render a mitigation with no delegations and one with a delegation, at 320 and 1440 pixels wide, in light and dark, with `just render`, and check the card sits under the Delegation heading where the table was, at its normal width, with its label whole at 320 pixels. If the demo cannot show it, render the stories instead, which are the same component the page draws. Rendered on 22 December 2026. This worktree's demo file was seeded before file teams, with no `.turva/team.yaml`, so the demo account may not delegate there and the page draws no Delegation section; reseeding it replaces its history, so it was left alone. The `NobodyYet`, `NobodyYetReadOnly`, `NobodyToOffer` and `Default` stories and `StatusLine`'s `Info` were rendered at 320, 390, 768 and 1440 pixels and at 200% zoom, in light and dark, with no findings: the card sits under the Delegation heading at its normal width, its label whole at 320 pixels, and the pop-up fits a 320 pixel screen with **Close** full width. The 320 pixel light picture of `NobodyYet` caught Storybook still loading, and the dark one shows the card.

- [x] `SAFETY.md` needs no change, and the commit body says why: the card shows on the same `canGive` the icon button used, and opens the same form, so who may delegate is unchanged.

## Human walk through

On the plan's branch, with the stack up and the demo data seeded, signed in as the demo account, a CSO on the demo file's team. A demo seeded before file teams has no team record, so the demo account sees no Delegation section: `./s/seed-demo --force` rebuilds it, replacing the demo's history. The seeded demo organisation, Riverbank Health Federation, has no other member, so step 2 shows the pop-up and step 3 adds a second fictional account. About 15 minutes.

1. [x] Open the demo safety file's **Mitigations** and save a fictional mitigation. On its page, the Delegation section shows a card, "Not delegated yet", with a **Delegate to a member** button, and no empty table or small icon button.
2. [x] Press **Delegate to a member**. A pop-up headed "Delegate" and the mitigation's ID, with an info icon beside "Nobody to delegate to", says nobody else in the organisation can be delegated it and that an administrator can invite someone, with no form. Press **Close**: the pop-up shuts and the focus is back on the button.
3. [x] Add a second fictional account to the organisation, following steps 2 and 3 of the organisation walk through in `demo/README.md`: register and confirm it, invite its email as administrator, then accept the invitation with the link `./s/mail --open` shows. Back as the demo account, reload the mitigation's page.
4. [x] Press **Delegate to a member**. The "Delegate" form opens with the member field focused.
5. [x] Choose the second account, write a fictional delegation ask and press **Delegate**. The form closes, the page says it was delegated, and the card is replaced by the table, with that member's row and the small icon button back in its bar.
6. [x] From the row's menu, choose **Remove access** and confirm. The row stays, badged "Removed", and no card comes back.

## Decisions

- **The card's button keeps the icon button's name**, **Delegate to a member**. Both open the same form, and one name means the page's tests and anyone who has learnt the page find it in the same place in the words.
- **A removed delegation keeps the table, not the card.** The card means nobody has ever been given the mitigation. Once someone has, the table is the record of who had access, for governance, and hiding it behind a card would hide that record.

## Debrief

Built on `feature/delegation-first-action-card`, unit 1.

### Your call

- [x] **The pop-up is headed "Delegate MIT-001", not "Nobody to delegate to".** - The plan titled the pop-up "Nobody to delegate to". It is laid out as `FormModal` shows how a send went instead: the dialog keeps the form's name, "Delegate" and the mitigation's ID, and "Nobody to delegate to" is the bold line beside the info icon. So it reads as the delegation dialog saying why it cannot go on. The other choice is a dialog named "Nobody to delegate to", with the text under it and no second title. My reading. (Unit 1.) Kept as built: seen in the human walk through, step 2. Answered in `/g`, 22 December 2026.
- [x] **`StatusLine` gained an `info` variant for the pop-up.** - The plan put an info icon in the form itself. `StatusLine` is the shared small icon, bold title and text that `FormModal` already uses, so the pop-up uses it with a new `info` variant, and the icon lives there. Every page can now use `variant="info"`. My reading. (Unit 1.) Kept as built. My call, technical. Answered in `/g`, 22 December 2026.

### Open risks

- [x] **The mitigation page itself was not rendered.** - This worktree's demo file was seeded before file teams and has no `.turva/team.yaml`, so the demo account may not delegate there and the page draws no Delegation section. Reseeding replaces the demo's history, so it was left alone, and the `AssignMitigationForm` and `StatusLine` stories were rendered instead, at every width in light and dark. The walk through's setup says how to reseed. (Unit 1.) Closed by the human walk through, run on the live page against a new team-managed file, "Delegation walk through", rather than the old demo. Answered in `/g`, 22 December 2026.

### Settled

- [x] **The card shows only to a CSO on the file's team.** Anyone else sees the empty table and "Not delegated yet.". (Unit 1.) Settled in discussion before the build. Answered in `/g`, 22 December 2026.
- [x] **A mitigation whose only delegation was removed keeps its table.** (Unit 1.) Settled in discussion before the build, and seen in the human walk through, step 6. Answered in `/g`, 22 December 2026.
- [x] **Both ways in stay enabled and open the pop-up when nobody can be offered.** (Unit 1.) Settled in discussion before the build. Answered in `/g`, 22 December 2026.
- [x] **"says when nobody is working on it, and still offers to delegate it" changed on purpose**, in `AssignMitigationForm.test.tsx`, because a CSO no longer sees the empty table. It is now "offers the first delegation as a card in the table's place". (Unit 1.) My call, technical. Answered in `/g`, 22 December 2026.

### Screenshots

1. The Delegation section of a mitigation nobody has been given, as a CSO on the team sees it, from the `NobodyYet` story.

   ![The first delegation card](screenshots/2026-12-22-first-delegation-action-card-plan-card.png)

2. The pop-up when nobody else in the organisation can be offered the mitigation, from the `NobodyToOffer` story.

   ![The nobody to delegate to pop-up](screenshots/2026-12-22-first-delegation-action-card-plan-nobody-to-delegate-to.png)
