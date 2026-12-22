import { MantineProvider } from "@mantine/core";
import { act, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import { PageMessageProvider } from "../components/page-message";
import {
  SAMPLE_FILE_DETAIL,
  SAMPLE_HAZARD_OPTIONS,
  SAMPLE_HEAD,
  SAMPLE_MITIGATION_OPTIONS,
  SAMPLE_RESPONSIBLE_PEOPLE,
} from "../test/safetyFile";
import { theme, cssVariablesResolver } from "../theme";
import { HazardDetailPage } from "./HazardDetailPage";
import { MitigationDetailPage } from "./MitigationDetailPage";
import { HazardFormPage } from "./HazardFormPage";
import { MitigationFormPage } from "./MitigationFormPage";
import {
  SafetyFileDetailPage,
  SafetyFileDocumentsPage,
  SafetyFileHazardsPage,
  SafetyFileMitigationsPage,
  SafetyFileAuditTrailPage,
} from "./SafetyFileDetailPage";

vi.mock("../auth/useSession", () => ({
  useSession: () => ({ user: { email: "cso@example.org", full_name: "Fictional CSO" } }),
}));

const slug = SAMPLE_FILE_DETAIL.safety_file.slug;
const hazard = SAMPLE_FILE_DETAIL.hazards?.[0];
const mitigation = SAMPLE_FILE_DETAIL.mitigations?.[0];
if (!hazard || !mitigation) throw new Error("Fictional evidence fixtures are required");
const FILE = SAMPLE_FILE_DETAIL.safety_file.name;
const HAZARD = `${hazard.id}: ${hazard.title}`;
const MITIGATION = `${mitigation.id}: ${mitigation.title}`;

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function show(element: ReactNode, pattern: string, initial: string) {
  // MainLayout holds the page messages in the app.
  const router = createMemoryRouter(
    [{ path: pattern, element: <PageMessageProvider>{element}</PageMessageProvider> }],
    { initialEntries: [initial] },
  );
  render(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
      <NavSublinkProvider>
        <RouterProvider router={router} />
      </NavSublinkProvider>
    </MantineProvider>,
  );
  return router;
}

/** Every detail/form gets a real-shaped response; nothing here writes evidence. */
function server() {
  const body = {
    ...SAMPLE_FILE_DETAIL,
    hazard,
    mitigation,
    can_edit: true,
    can_give: false,
    delegations: [],
    member_choices: [],
    submissions: [],
  };
  const fetcher = vi.fn(async (url: string) => {
    if (url.includes("hazard-options")) return response(SAMPLE_HAZARD_OPTIONS);
    if (url.includes("mitigation-options")) return response(SAMPLE_MITIGATION_OPTIONS);
    if (url.endsWith("/responsible-people/"))
      return response({ people: SAMPLE_RESPONSIBLE_PEOPLE, head_sha: SAMPLE_HEAD });
    return response(body);
  });
  vi.stubGlobal("fetch", fetcher);
  return { body, fetcher };
}

afterEach(() => vi.unstubAllGlobals());

const ROUTES = [
  {
    name: "file",
    element: <SafetyFileDetailPage />,
    pattern: "/safety-files/:slug",
    initial: `/safety-files/${slug}`,
    next: "/safety-files/another-file",
    title: FILE,
  },
  {
    name: "hazard",
    element: <HazardDetailPage />,
    pattern: "/safety-files/:slug/hazards/:hazardId",
    initial: `/safety-files/${slug}/hazards/HAZ-001`,
    next: `/safety-files/${slug}/hazards/HAZ-002`,
    title: HAZARD,
  },
  {
    name: "mitigation",
    element: <MitigationDetailPage />,
    pattern: "/safety-files/:slug/mitigations/:mitigationId",
    initial: `/safety-files/${slug}/mitigations/MIT-001`,
    next: `/safety-files/${slug}/mitigations/MIT-002`,
    title: MITIGATION,
  },
  {
    name: "hazard edit form",
    element: <HazardFormPage editing />,
    pattern: "/safety-files/:slug/hazards/:hazardId/edit",
    initial: `/safety-files/${slug}/hazards/HAZ-001/edit`,
    next: `/safety-files/${slug}/hazards/HAZ-002/edit`,
    title: HAZARD,
  },
  {
    name: "mitigation edit form",
    element: <MitigationFormPage editing />,
    pattern: "/safety-files/:slug/mitigations/:mitigationId/edit",
    initial: `/safety-files/${slug}/mitigations/MIT-001/edit`,
    next: `/safety-files/${slug}/mitigations/MIT-002/edit`,
    title: "Edit MIT-001",
  },
] as const;

describe.each(ROUTES)("opened evidence identity: $name (TH-001)", (route) => {
  it("removes previous evidence and actions immediately, and ignores an abandoned reply", async () => {
    const { body, fetcher } = server();
    const router = show(route.element, route.pattern, route.initial);
    await screen.findByRole("heading", { level: 1, name: route.title });
    let resolve!: (reply: Response) => void;
    fetcher.mockImplementationOnce(
      () =>
        new Promise<Response>((done) => {
          resolve = done;
        }),
    );
    await act(() => router.navigate(route.next));
    expect(screen.queryByRole("heading", { name: route.title })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: /Edit hazard|Edit mitigation|Save hazard|Save mitigation/,
      }),
    ).not.toBeInTheDocument();

    await act(() => router.navigate(route.initial));
    await screen.findByRole("heading", { name: route.title });
    await act(async () =>
      resolve(
        response({
          ...body,
          safety_file: { ...body.safety_file, name: "Abandoned evidence" },
          hazard: { ...hazard, title: "Abandoned evidence" },
          mitigation: { ...mitigation, title: "Abandoned evidence" },
        }),
      ),
    );
    expect(screen.queryByText(/Abandoned evidence/)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Abandoned evidence")).not.toBeInTheDocument();
  });

  it("does not carry a previous route's error into the next successful read", async () => {
    const { fetcher } = server();
    fetcher.mockImplementationOnce(async () => response({ detail: "Not found." }, 404));
    const router = show(route.element, route.pattern, route.initial);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Not found|does not exist/);
    await act(() => router.navigate(route.next));
    await screen.findByRole("heading", { name: route.title });
    expect(screen.queryByText(/Not found\.|does not exist.*access/)).not.toBeInTheDocument();
  });
});

it.each([
  ["documents", <SafetyFileDocumentsPage />],
  ["hazards", <SafetyFileHazardsPage />],
  ["mitigations", <SafetyFileMitigationsPage />],
  ["audit-trail", <SafetyFileAuditTrailPage />],
] as const)("keeps the validation warning on a direct %s visit", async (part, element) => {
  const problem = "HAZ-009 refers to missing MIT-009.";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => response({ ...SAMPLE_FILE_DETAIL, problems: [problem] })),
  );
  show(element, `/safety-files/:slug/${part}`, `/safety-files/${slug}/${part}`);
  expect(await screen.findByRole("alert")).toHaveTextContent(problem);
});
