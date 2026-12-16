# Form errors after typing plan

Turva's forms check each field on every key press. While somebody is still typing an email address, the field turns red after the first letter and says "Enter a valid email address" until the address is complete. Nothing is wrong yet: they have not finished. An error that comes too early reads as a mistake the person made. It is stressful, especially for people with dyslexia or anxiety. It trains people to ignore red messages, which matters in a safety tool. A screen reader may announce it on each key press. GOV.UK and NHS design guidance both say not to check a field while somebody types in it. Issue #331 records it, found while testing #321.

The cause is one setting. The shared `Form` creates every form with React Hook Form's `mode: "onChange"`, at `frontend/src/components/form/Form/Form.tsx` line 218, and no form sets its own. The outcome is that a field is first checked when somebody leaves it, then rechecked on every key press, so an error clears as soon as the entry is fixed. Making the change once in `Form` puts every form right at once, and the save button keeps working as it does now.

## Open questions

- [x] **Is a field first checked when somebody leaves it, or only when the form is submitted?** - When somebody leaves it: React Hook Form's `mode: "onTouched"`. `SubmitButton` stays greyed out until the form is valid, so on a form that checks only on submit, somebody who had typed half an address would see a disabled button with no error and no reason. Leaving the field shows them why, and once a field has been left, each key press rechecks it, so a fixed error clears at once. Decided by the author when starting the build, 16 December 2026.

## Phase 1: check a field once somebody leaves it

- [x] In `frontend/src/components/form/Form/Form.tsx`, change `useForm<T>({ defaultValues, mode: "onChange" })` to `mode: "onTouched"`. Leave `reValidateMode` at its default, `onChange`, so a field rechecks on every key press after a failed submit, as it does now. Add a short comment saying why: no error while somebody is still typing a field for the first time, as GOV.UK and NHS guidance ask, and the field is checked when they leave it, because the save button is greyed out until the form is valid. React Hook Form 7.92 still works out `isValid` in this mode whenever something reads it (`_setValid` runs when `isValid` is tracked, whatever the mode), and `SubmitButton` reads it through `useFormState`, so the button still greys out and comes back as it does now.
- [x] In `frontend/src/components/form/Form/Form.mdx`, say when a field is checked: first when somebody leaves it, then on every change, and on submit. Say that the save button follows the form's validity from the first key press, even while no error shows.
- [x] In `frontend/src/components/form/Form/Form.test.tsx`, add tests on a form with one email field with a pattern rule, as the sign-in page has:
  - typing a partial address, such as "outsider@", shows no error and leaves the field without `aria-invalid`;
  - the save button is still unavailable while that partial address is in the field, so its disabled state still follows the form's validity;
  - leaving the field, with `user.tab()`, shows the error;
  - typing the rest of a valid address then clears the error at once, without leaving the field again, and the save button becomes available;
  - after the field has been left with a valid address, editing it back to an invalid one shows the error on that key press, which is `onTouched`'s recheck.
- [x] Run the frontend tests that type into a form and look for an error, and update any that relied on an error showing before the field was left. The likely ones are `src/pages/account-workflows.test.tsx`, `src/pages/workflows.test.tsx`, `src/pages/hazard-writes.test.tsx`, `src/pages/mitigation-writes.test.tsx`, `src/components/safety/MitigationForm.test.tsx` and `src/components/safety/ProposedWorkflows.integrity.test.tsx`, though the hazard and mitigation forms keep their own draft and may not use `Form`. A test that expects an error straight after typing tests the old behaviour, which this phase changes on purpose, so the fix is to leave the field first, with `user.tab()`, never to drop the assertion. Name each one changed in the pull request's `### Decisions to check`. Ran the whole frontend unit suite once on 16 December 2026 to find them: none needed changing. One existing comment in `Form.test.tsx` that named `onChange` was reworded. The hazard and mitigation forms keep their own draft and do not use `Form`; one `HazardForm` test failed once under the full suite's load and passed three times on its own, a timing flake this change does not touch.
- [x] Run `npx vitest run` on `src/components/form` and each test file changed above, and the stories of the form components in light and dark with the Storybook accessibility tests, since an error's `aria-invalid` and its message now appear later. Ran on 16 December 2026: `npx vitest run --project unit src/components/form` (17 files, 230 tests), and the stories under `src/components/form/Form`, `EmailField.stories.tsx` and `src/pages` in `storybook-light` and `storybook-dark` (8 files, 48 tests), all passing. The new tests were also run against `onChange`, where the first of them fails, so they hold the change in place.
- [x] Render the sign-in page, registration page and an organisation's invite form part way through typing an email address, at 320 and 1440 pixels wide, in light. `just render` cannot type into a field, so these were taken with the frontend's own Playwright, typing as a person would, on 16 December 2026. Each shows no red error. Render the sign-in page again after leaving the field, showing the error.
- [x] `SAFETY.md` needs no change, and the commit body says why: this changes only when a field's error first appears, not what is checked, refused or saved, and touches no evidence, permission, attribution or risk derivation.

## Human walk through

On the plan's branch, with the stack up (`./s/up -d`) and the demo data seeded (`./s/seed-demo`). About 5 minutes.

1. [x] Sign out, then open the sign-in page and type "outsider@" into **Email address**. No red error appears, and **Sign in** stays unavailable.
2. [x] Press Tab to leave the field. The field turns red and says "Enter a valid email address".
3. [x] Go back into the field and finish the address as `outsider@example.org`. The error clears as the last letter is typed, before leaving the field.
4. [x] Open the registration page and type part of an email address. No error appears until the field is left, and **Create account** stays unavailable.
5. [x] Sign in as the demo account, open an organisation's page and start inviting a member. Type part of an address into **Invitee's email address**. No error appears until the field is left.

## Decisions

- **One change in the shared `Form`, not one per page.** Every form takes its mode from `Form`, so changing it there puts every form right at once and keeps them the same. A page that wanted a different rule would make Turva's forms behave differently from one another, which is the confusion this fixes.
- **The save button stays greyed out until the form is valid.** #331 asks that its behaviour does not change. GOV.UK advises against disabling a submit button at all, but that is a wider change than this issue, and checking a field when somebody leaves it is what lets them see why the button is unavailable.
