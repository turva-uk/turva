/**
 * Finds a link in the last email the throwaway stack sent.
 *
 * The screenshot run's stack prints each email to the web container's log,
 * through Django's console backend, as `demo/console_email.py` reads it.
 * A story follows the link a person would click. The link is a bearer
 * token, so it is returned as a path for the story to open, and never
 * printed or saved.
 */

import { execFileSync } from "child_process";
import path from "path";

/** The repository root, where `docker-compose.yml` is. */
const ROOT = path.resolve(import.meta.dirname, "../../..");

/** The web container's log, from the Compose project the run started. */
function webLog(): string {
  // COMPOSE_PROJECT_NAME and the stack's other settings come from
  // s/user-stories/throwaway-stack.sh, through the environment.
  return execFileSync("docker", ["compose", "logs", "--no-color", "--no-log-prefix", "web"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Undo quoted-printable wrapping: soft line breaks and escaped bytes. */
function unwrap(text: string): string {
  return text
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * The path of the last link in the log that matches *pattern*, such as
 * `/accounts/verify/<id>/<token>/`. Throws when there is none, so a story
 * stops rather than photographing the wrong page.
 */
export function latestLinkPath(pattern: RegExp): string {
  const found = [...unwrap(webLog()).matchAll(new RegExp(pattern, "g"))];
  const last = found.at(-1);

  if (last === undefined) {
    throw new Error(`No email in the web log holds a link like ${pattern}`);
  }

  return last[0];
}
