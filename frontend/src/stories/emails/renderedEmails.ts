/**
 * The committed email renders, for the Foundations/Emails story and step 1
 * of the journey's user story 7.
 *
 * The backend renders each styled email with sample values into
 * `rendered/` (`just email-preview`), with an `index.json` holding the
 * inbox line each shows above its email. `app/emails/tests/test_previews.py`
 * fails when the templates change and the renders are not updated, so what
 * Storybook shows is what the renderer makes.
 *
 * Sent emails are rendered from the same templates, with real values. The
 * package docstring in `app/emails/__init__.py` says which go out styled.
 */

import index from "./rendered/index.json";

/** One preview's entry in `index.json`. */
export interface RenderedEmailEntry {
  /** The preview's id, such as "organisation-invitation" */
  id: string;
  /** What the story's control calls it */
  label: string;
  /** The render's file name in `rendered/` */
  file: string;
  subject: string;
  /** The line an inbox shows after the subject */
  preheader: string;
  /** The sender's display name */
  fromName: string;
}

/**
 * Which colours to show the email in. "client" leaves it to the viewer's
 * own setting, as a mail client does; "light" and "dark" force one.
 */
export type EmailScheme = "client" | "light" | "dark";

export interface RenderedEmail extends RenderedEmailEntry {
  /** The whole HTML document */
  html: string;
}

const renders = import.meta.glob<string>("./rendered/*.html", {
  query: "?raw",
  import: "default",
  eager: true,
});

const entries: readonly RenderedEmailEntry[] = index;

/** Every preview id, in the order the backend lists them. */
export const emailIds: string[] = entries.map((entry) => entry.id);

/** What each preview is called in the story's control. */
export const emailLabels: Record<string, string> = Object.fromEntries(
  entries.map((entry) => [entry.id, entry.label]),
);

/** The media query the email's dark colours sit under. */
const DARK_QUERY = "@media (prefers-color-scheme: dark)";

/**
 * One rendered email.
 *
 * `scheme` "dark" rewrites the email's dark mode query to always apply, and
 * "light" to never apply, so the preview shows the colours asked for
 * whatever the viewer's own setting.
 *
 * The renders point their images at the site root (`/email/...`), which is
 * right for the app but not for a Storybook published under a sub-path, so
 * each `src` is resolved against Vite's base URL.
 */
export function renderedEmail(id: string, scheme: EmailScheme = "client"): RenderedEmail {
  const entry = entries.find((candidate) => candidate.id === id);

  if (!entry) {
    throw new Error(`No rendered email "${id}". Run just email-preview.`);
  }

  const html = renders[`./rendered/${entry.file}`];

  if (html === undefined) {
    throw new Error(`Missing render ${entry.file}. Run just email-preview.`);
  }

  const withAssets = html.replace(
    /src="\/([^"]*)"/g,
    (_match, path: string) => `src="${import.meta.env.BASE_URL}${path}"`,
  );
  const query = { client: DARK_QUERY, light: "@media not all", dark: "@media all" }[scheme];

  return { ...entry, html: withAssets.replace(DARK_QUERY, query) };
}
