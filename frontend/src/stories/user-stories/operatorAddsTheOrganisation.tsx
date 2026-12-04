/**
 * The steps of the journey's story 4, "An operator adds the organisation".
 *
 * Today the operator adds an organisation at the command line, with
 * `provision_organisation`, which the first step shows as a made-up
 * terminal. The second step is a page Turva could have instead, for the
 * operator alone, made up in Storybook inside the app's own frame. Every
 * name in them is made up.
 */

import type { Step } from "./steps";
import AppFrame from "./views/AppFrame";
import CreateOrganisationView from "./views/CreateOrganisationView";
import TerminalView from "./views/TerminalView";

export const OPERATOR_ADDS_THE_ORGANISATION: readonly Step[] = [
  {
    title: "Add the organisation at the command line",
    caption:
      "The operator adds the client's organisation and names its lead CSO as the first administrator.",
    plain: true,
    terminal: true,
    view: () => (
      <TerminalView
        label="Adding the organisation"
        lines={[
          {
            command:
              'kubectl exec deploy/turva-web --namespace turva -- python manage.py provision_organisation --name "Riverbank Health Federation" --administrator a.patel@riverbank.example.nhs.uk',
          },
          {
            output:
              "Provisioned Riverbank Health Federation: 6a515742-ccf4-4945-af3f-bd2c91321c63. No safety-file access or CSO role was granted.",
          },
        ]}
      />
    ),
  },
  {
    title: "Or a page for the operator",
    caption:
      "A page could do the same, for the operator alone. Nobody else could create an organisation, so naming one would still give nobody any rights in it.",
    plain: true,
    view: () => (
      <AppFrame
        signedInAs="the operator"
        sublink={{
          parent: "/organisations",
          to: "/organisations/new",
          label: "Create an organisation",
        }}
      >
        <CreateOrganisationView />
      </AppFrame>
    ),
  },
];
