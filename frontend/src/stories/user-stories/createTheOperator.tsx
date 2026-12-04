/**
 * The steps of the journey's story 2, "Create the operator".
 *
 * Turva has no operator role: an operator is whoever can run commands on
 * the server. `createsuperuser` makes them an account, which they then use
 * to sign in to Turva's admin site. The step is a made-up terminal; every
 * name in it is a sample.
 */

import type { Step } from "./steps";
import TerminalView from "./views/TerminalView";

export const CREATE_THE_OPERATOR: readonly Step[] = [
  {
    title: "Create the operator's account",
    caption:
      "An engineer in the client's IT team creates their own account from the command line. With it they can sign in to Turva's admin site, which is for looking after accounts and organisations.",
    plain: true,
    terminal: true,
    view: () => (
      <TerminalView
        label="Creating the operator's account"
        lines={[
          {
            command:
              "kubectl exec --stdin --tty deploy/turva-web --namespace turva -- python manage.py createsuperuser",
          },
          { output: "Email address: t.whitaker@riverbank.example.nhs.uk" },
          { output: "First name: Tom" },
          { output: "Last name: Whitaker" },
          { output: "Password:" },
          { output: "Password (again):" },
          { output: "Superuser created successfully." },
        ]}
      />
    ),
  },
];
