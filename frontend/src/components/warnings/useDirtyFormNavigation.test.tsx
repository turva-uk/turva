/**
 * useDirtyFormNavigation tests
 *
 * The one leave-page process: a link, the back button, a cancel button,
 * and the browser's own warning for a typed address, reload or tab close.
 */
import { describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createMemoryRouter,
  Link,
  MemoryRouter,
  RouterProvider,
  useNavigate,
} from "react-router";

import { renderWithMantine } from "@/test/test-utils";

import { DISCARD_WHILE_SAVING_MESSAGE, SAVE_IN_PROGRESS_MESSAGE } from "./messages";
import useDirtyFormNavigation from "./useDirtyFormNavigation";

interface HarnessProps {
  unsaved?: boolean;
  saving?: boolean;
  isBusy?: () => boolean;
  onLeave?: () => void;
  onDiscard?: () => void;
  onSaved?: (movedOn: boolean) => void;
}

function Harness({
  unsaved = false,
  saving = false,
  isBusy,
  onLeave,
  onDiscard = () => {},
  onSaved = () => {},
}: HarnessProps) {
  const navigate = useNavigate();
  const leaving = useDirtyFormNavigation({ unsaved, saving, isBusy, onLeave });

  return (
    <>
      <Link to="/elsewhere">Elsewhere</Link>
      <button
        type="button"
        onClick={() => leaving.leaveWithoutAsking(() => void navigate("/elsewhere"))}
      >
        Go on purpose
      </button>
      <button type="button" onClick={() => leaving.leaveWithoutAsking(() => {})}>
        Lift once
      </button>
      <button type="button" onClick={leaving.noteEdit}>
        Edit
      </button>
      <button type="button" onClick={leaving.startSave}>
        Send save
      </button>
      <button
        type="button"
        onClick={() => onSaved(leaving.afterSave(() => void navigate("/elsewhere")))}
      >
        Save answered
      </button>
      <button type="button" onClick={() => leaving.confirmDiscard(onDiscard)}>
        Cancel
      </button>
      {leaving.guard}
    </>
  );
}

function renderGuarded(props: HarnessProps = {}) {
  const router = createMemoryRouter(
    [
      { path: "/edit", element: <Harness {...props} /> },
      { path: "/elsewhere", element: <p>Another page</p> },
    ],
    { initialEntries: ["/elsewhere", "/edit"], initialIndex: 1 },
  );

  renderWithMantine(<RouterProvider router={router} />);

  return router;
}

function unload(): Event {
  const event = new Event("beforeunload", { cancelable: true });

  window.dispatchEvent(event);

  return event;
}

describe("useDirtyFormNavigation", () => {
  it("asks before a link leaves unsaved work, and Stay keeps the page", async () => {
    const user = userEvent.setup();
    renderGuarded({ unsaved: true });

    await user.click(screen.getByRole("link", { name: "Elsewhere" }));
    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Stay" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText("Another page")).not.toBeInTheDocument();
  });

  it("leaves through Leave page, and runs onLeave first", async () => {
    const user = userEvent.setup();
    const onLeave = vi.fn();
    renderGuarded({ unsaved: true, onLeave });

    await user.click(screen.getByRole("link", { name: "Elsewhere" }));
    await user.click(await screen.findByRole("button", { name: "Leave page" }));

    expect(await screen.findByText("Another page")).toBeInTheDocument();
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("asks before the back button leaves unsaved work", async () => {
    const router = renderGuarded({ unsaved: true });

    await act(() => router.navigate(-1));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/edit");
  });

  it("lets a link go without asking when nothing is unsaved", async () => {
    const user = userEvent.setup();
    renderGuarded();

    await user.click(screen.getByRole("link", { name: "Elsewhere" }));

    expect(await screen.findByText("Another page")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says a save is in progress while one is being sent", async () => {
    const user = userEvent.setup();
    renderGuarded({ saving: true });

    await user.click(screen.getByRole("link", { name: "Elsewhere" }));

    expect(await screen.findByText(SAVE_IN_PROGRESS_MESSAGE)).toBeInTheDocument();
  });

  it("asks while a save is pressed but not yet rendered as saving", async () => {
    const user = userEvent.setup();
    renderGuarded({ isBusy: () => true });

    await user.click(screen.getByRole("link", { name: "Elsewhere" }));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeInTheDocument();
  });

  it("lifts the guard for one deliberate move only", async () => {
    const user = userEvent.setup();
    renderGuarded({ unsaved: true });

    await user.click(screen.getByRole("button", { name: "Lift once" }));
    await user.click(screen.getByRole("link", { name: "Elsewhere" }));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeInTheDocument();
  });

  it("moves on without asking when leaving on purpose", async () => {
    const user = userEvent.setup();
    renderGuarded({ unsaved: true });

    await user.click(screen.getByRole("button", { name: "Go on purpose" }));

    expect(await screen.findByText("Another page")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("moves on after a save when nothing was edited since it was sent", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    renderGuarded({ unsaved: true, onSaved });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Send save" }));
    await user.click(screen.getByRole("button", { name: "Save answered" }));

    expect(onSaved).toHaveBeenCalledWith(true);
    expect(await screen.findByText("Another page")).toBeInTheDocument();
  });

  it("stays after a save when something was edited since it was sent", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    renderGuarded({ unsaved: true, onSaved });

    await user.click(screen.getByRole("button", { name: "Send save" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Save answered" }));

    expect(onSaved).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Another page")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("cancels at once when nothing is unsaved", async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    renderGuarded({ onDiscard });

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onDiscard).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks before a cancel throws unsaved work away", async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    renderGuarded({ unsaved: true, onDiscard });

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      await screen.findByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onDiscard).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(await screen.findByRole("button", { name: "Discard changes" }));

    await waitFor(() => expect(onDiscard).toHaveBeenCalledOnce());
  });

  it("asks before a cancel while a save is still being sent", async () => {
    // Discarding then would lose the page that says how the save went,
    // just as leaving would, so it asks in the same way.
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    renderGuarded({ saving: true, onDiscard });

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      await screen.findByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
    expect(screen.getByText(DISCARD_WHILE_SAVING_MESSAGE)).toBeInTheDocument();
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it("asks the browser to warn while unsaved or saving, and not otherwise", () => {
    const { unmount } = renderWithMantine(<Unrouted unsaved saving={false} />);
    expect(unload().defaultPrevented).toBe(true);
    unmount();

    const saving = renderWithMantine(<Unrouted unsaved={false} saving />);
    expect(unload().defaultPrevented).toBe(true);
    saving.unmount();

    renderWithMantine(<Unrouted unsaved={false} saving={false} />);
    expect(unload().defaultPrevented).toBe(false);
  });

  it("throws inside a router that cannot block a link", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() =>
      render(
        <MemoryRouter>
          <Unrouted unsaved saving={false} />
        </MemoryRouter>,
      ),
    ).toThrow(/requires a data router/);

    vi.mocked(console.error).mockRestore();
  });
});

/** The hook with no data router, for the browser warning and the throw. */
function Unrouted({ unsaved, saving }: { unsaved: boolean; saving: boolean }) {
  return useDirtyFormNavigation({ unsaved, saving }).guard;
}
