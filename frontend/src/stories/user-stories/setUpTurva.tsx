/**
 * The steps of the journey's story 1, "Set up Turva on the client's
 * server".
 *
 * The client's IT team installs Turva on their own Kubernetes cluster with
 * Helm, as ADR 0008 decides. The one step is a made-up terminal, only to
 * show this happens at a command line: the Helm chart, the backups and the
 * health check are still to be built, in #122, #141 and #142. Every name,
 * address and value is a sample.
 */

import type { Step } from "./steps";
import TerminalView from "./views/TerminalView";

export const SET_UP_TURVA: readonly Step[] = [
  {
    title: "Install Turva on site",
    caption: "The client's IT team installs Turva on their own servers from the command line.",
    plain: true,
    terminal: true,
    view: () => (
      <TerminalView
        label="Installing Turva"
        lines={[
          { command: "kubectl create namespace turva" },
          { output: "namespace/turva created" },
          {
            command:
              "kubectl create secret generic turva-secrets --namespace turva --from-env-file=turva.env",
          },
          { output: "secret/turva-secrets created" },
          {
            command: "helm install turva turva/turva --namespace turva --values values.yaml",
          },
          { output: "NAME: turva" },
          { output: "STATUS: deployed" },
          { output: "Web replicas: 1, upgrade strategy: Recreate." },
          { output: "Backups: nightly at 02:00, safety files and database together." },
          { command: "kubectl get pods --namespace turva" },
          { output: "NAME                          READY   STATUS      RESTARTS   AGE" },
          { output: "turva-postgres-0              1/1     Running     0          2m" },
          { output: "turva-migrate-7xk2p           0/1     Completed   0          2m" },
          { output: "turva-web-6d9f8b7c4d-q4zrt    1/1     Running     0          1m" },
          { command: "curl https://turva.example.nhs.uk/health/" },
          { output: '{"status": "ok", "database": "ok", "safety_files": "ok"}' },
        ]}
      />
    ),
  },
];
