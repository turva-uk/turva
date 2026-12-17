/**
 * The HTTP client for Turva's API.
 *
 * Two things here are not optional, and the frontend this replaced got both
 * wrong because it was written against a FastAPI backend that did not need
 * them.
 *
 * **CSRF.** Django enforces a CSRF token on every unsafe method. The removed
 * frontend sent `credentials: "include"` but no token at all, so every POST
 * against the current backend would be refused. The token is read from the
 * `csrftoken` cookie and echoed in `X-CSRFToken`, which is Django's documented
 * pattern.
 *
 * **Errors are never silent.** `fetch` does not reject on a 4xx or 5xx, so a
 * failed save looks exactly like a successful one unless the status is
 * checked. In a tool where a half-saved hazard is a safety concern - TH-001,
 * an incomplete safety case presented as complete - that is not a UX detail.
 * Every non-2xx here throws `ApiError`, so a caller that forgets to handle a
 * failure gets a visible exception rather than a blank form that looks saved.
 */

const API_ROOT = import.meta.env.VITE_API_ROOT ?? "/api/v1";

/** The full address of an API path, for an element that fetches it itself, such as an image. */
export function apiUrl(path: string): string {
  return `${API_ROOT}${path}`;
}

/** A field-keyed map of validation messages, as DRF returns them. */
export type FieldErrors = Record<string, string[]>;

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldErrors;

  constructor(status: number, message: string, fieldErrors: FieldErrors = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }

  /** The caller is not signed in, or their session has expired. */
  get isUnauthenticated(): boolean {
    return this.status === 401;
  }

  /**
   * Signed in, but not permitted. For Turva this most often means an
   * unconfirmed email address rather than a missing role, so the message is
   * worth showing rather than replacing with a generic refusal.
   */
  get isForbidden(): boolean {
    return this.status === 403;
  }
}

function csrfToken(): string {
  // `document.cookie` rather than a stored copy: Django rotates the token on
  // login, and a value captured at page load would be stale from then on.
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]*)/);
  return match?.[1] ? decodeURIComponent(match[1]) : "";
}

/** DRF can nest field errors; Mantine uses dotted paths for nested inputs. */
function flattenErrors(value: unknown, path = "", errors: FieldErrors = {}): FieldErrors {
  if (typeof value === "string") {
    (errors[path || "non_field_errors"] ??= []).push(value);
  } else if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      flattenErrors(entry, typeof entry === "string" ? path : `${path}.${index}`, errors),
    );
  } else if (value && typeof value === "object") {
    Object.entries(value).forEach(([key, entry]) =>
      flattenErrors(entry, path ? `${path}.${key}` : key, errors),
    );
  }
  return errors;
}

/**
 * What to tell a person when a failure carries no reason of its own.
 *
 * Turva's own errors are JSON with a reason in them, a `detail` or a field
 * error. Its refusals are too: an expired session or a stale CSRF token gets
 * a 403 with a `detail`, which is shown as it is and never reaches here. A
 * reply with no reason came from somewhere else: Caddy when it cannot reach
 * the server (502, 503, 504), an error page when the server failed before it
 * could answer (500), or a proxy in front of Turva refusing the request (401,
 * 403), which a reload and a fresh sign-in usually put right. A blank reason
 * counts as none. The bare status line, such as "502 Bad Gateway", means
 * nothing to someone preparing a PDF, so the words say what happened and what
 * to do. The status line goes to the console for whoever has to find out why.
 *
 * @param status - The HTTP status of the failed response.
 * @returns A sentence for the person, with what to do next.
 */
export function plainFailure(status: number): string {
  if (status === 502 || status === 503 || status === 504) {
    return "Turva is not responding at the moment. Try again in a minute.";
  }

  if (status === 500) {
    return "Something went wrong in Turva. Try again in a minute.";
  }

  if (status === 401 || status === 403) {
    return "Turva refused this. Reload the page, sign in again if asked, and try again.";
  }

  return "Turva could not finish this. Try again in a minute.";
}

async function describeFailure(response: Response): Promise<ApiError> {
  let detail: string | null = null;
  let fieldErrors: FieldErrors = {};

  try {
    const body = await response.json();
    if (typeof body?.detail === "string") {
      // A blank detail is no reason at all, so the plain words stand in.
      detail = body.detail.trim() ? body.detail : null;
    } else if (body && typeof body === "object") {
      // Never cast nested objects to string arrays: the save handler would
      // throw while trying to join them and lose the useful validation error.
      fieldErrors = flattenErrors(body);
      const first = Object.values(fieldErrors)
        .flat()
        .find((message) => message.trim());
      if (first !== undefined) {
        detail = first;
      }
    }
  } catch {
    // A non-JSON body, such as a proxy's error page. It has no reason to
    // show, so the plain words below stand in for one.
  }

  if (detail === null) {
    console.warn(
      `Turva API failure with no reason given: ${response.status} ${response.statusText}`,
    );
    detail = plainFailure(response.status);
  }

  return new ApiError(response.status, detail, fieldErrors);
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** A form with a file in it, sent as multipart. The browser sets its type. */
  form?: FormData;
  signal?: AbortSignal;
  responseType?: "json" | "blob";
  /** For a blob, the content types it may be. A PDF unless given. */
  blobTypes?: readonly string[];
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const blobTypes = options.blobTypes ?? ["application/pdf"];
  const headers: Record<string, string> = {
    Accept:
      options.responseType === "blob"
        ? `${blobTypes.join(", ")}, application/json`
        : "application/json",
  };

  if (options.body !== undefined && options.form !== undefined) {
    throw new Error("A request sends a JSON body or a form, not both.");
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers["X-CSRFToken"] = csrfToken();
  }

  let response: Response;
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      method,
      headers,
      // Send and accept the session cookie. Without this the API treats every
      // request as anonymous, whatever the user did on the login screen.
      credentials: "include",
      body:
        options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
      signal: options.signal,
    });
  } catch (cause) {
    // A dropped connection or a blocked request. Reported as a failure rather
    // than swallowed, for the reason at the top of this file. The original
    // error is kept as `cause` so the console still shows what actually
    // happened.
    const failure = new ApiError(
      0,
      "Could not reach Turva. Check your connection and try again.",
      {},
    );
    failure.cause = cause;
    throw failure;
  }

  if (!response.ok) {
    throw await describeFailure(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  if (options.responseType === "blob") {
    const type = response.headers.get("Content-Type") ?? "";
    if (!blobTypes.some((expected) => type.startsWith(expected))) {
      throw new ApiError(
        response.status,
        blobTypes.length === 1 && blobTypes[0] === "application/pdf"
          ? "Turva did not return a PDF. No download was prepared."
          : "Turva did not return the expected file. No download was prepared.",
      );
    }
    return (await response.blob()) as T;
  }
  return (await response.json()) as T;
}

export const api = {
  download: (path: string, blobTypes?: readonly string[]) =>
    request<Blob>(path, { responseType: "blob", blobTypes }),
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: "POST", form }),
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { method: "GET", signal }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
};
