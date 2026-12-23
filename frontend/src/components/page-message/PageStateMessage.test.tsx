/**
 * PageStateMessage tests: a state message shows directly under the page's
 * title wherever on the page it is written.
 */

import { useEffect, useState } from "react";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { IconAlertTriangle } from "@/components/icons/appIcons";
import { PageHeader } from "@/components/typography";
import {
  expectDirectlyBelowTitle,
  renderWithMantine,
  renderWithRouter,
} from "@/test/test-utils";
import { PopUpModal } from "./InPopUp";
import { usePageMessage } from "./PageMessageContext";
import PageMessageSlot from "./PageMessageSlot";
import PageStateMessage from "./PageStateMessage";

function Message({ title = "Linked hazard unavailable" }: { title?: string }) {
  return (
    <PageStateMessage
      icon={<IconAlertTriangle />}
      colour="warning"
      title={title}
      description="HAZ-003 could not be read."
    />
  );
}

/** A page whose message is written below its content, shown on a press. */
function PageWithLateMessage() {
  const [shown, setShown] = useState(false);

  return (
    <>
      <PageHeader title="MIT-001" />
      <p>The mitigation&apos;s description.</p>
      <button type="button" onClick={() => setShown(true)}>
        Check the link
      </button>
      {shown && <Message />}
    </>
  );
}

/** Pushes the outcome of a save, as a page does after a press. */
function PushedOutcome() {
  const { showMessage } = usePageMessage();

  useEffect(() => {
    showMessage({ variant: "success", title: "Mitigation saved" });
  }, [showMessage]);

  return null;
}

/** Makes every element's top sit where given, as if the page were scrolled. */
function placeEverythingAt(top: number) {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    top,
    bottom: top + 10,
    left: 0,
    right: 100,
    width: 100,
    height: 10,
    x: 0,
    y: top,
    toJSON: () => ({}),
  });
}

describe("PageStateMessage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows directly under the title when written at the bottom of the page", async () => {
    renderWithRouter(
      <>
        <PageHeader title="MIT-001" />
        <p>The mitigation&apos;s description.</p>
        <p>Its linked hazards.</p>
        <Message />
      </>,
    );

    expectDirectlyBelowTitle(await screen.findByText("Linked hazard unavailable"));
  });

  it("shows directly below a title with a subtitle and an action", async () => {
    renderWithRouter(
      <>
        <PageHeader
          title="MIT-001"
          subtitle="In BP@Home"
          action={<button type="button">Edit</button>}
        />
        <p>The mitigation&apos;s description.</p>
        <Message />
      </>,
    );

    expectDirectlyBelowTitle(await screen.findByText("Linked hazard unavailable"));
  });

  it("shows several in the order they appeared, after the outcome of a save", async () => {
    renderWithRouter(
      <>
        <PageHeader title="MIT-001" />
        <p>The mitigation&apos;s description.</p>
        <Message title="This safety file does not validate" />
        <Message title="Linked hazard unavailable" />
        <PushedOutcome />
      </>,
    );

    const saved = await screen.findByText("Mitigation saved");
    const first = screen.getByText("This safety file does not validate");
    const second = screen.getByText("Linked hazard unavailable");

    expectDirectlyBelowTitle(saved);
    expect(
      saved.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByText("The mitigation's description.").compareDocumentPosition(first) &
        Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
  });

  it("shows a recovery link straight after the card, outside it", async () => {
    renderWithRouter(
      <>
        <PageHeader title="Organisation" />
        <p>The organisation&apos;s members.</p>
        <PageStateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Change recorded; view not refreshed"
          description="These forms may now be stale."
          recovery={<a href="/organisations/1">Open the latest organisation</a>}
        />
      </>,
    );

    const card = await screen.findByTestId("page-state-message");
    const link = screen.getByRole("link", { name: "Open the latest organisation" });

    expectDirectlyBelowTitle(card);
    expect(card).toContainElement(link);
    expect(screen.getByTestId("state-message")).not.toContainElement(link);
  });

  it("puts an alert's role round the card and its link, unnamed, so all of it is read", async () => {
    renderWithRouter(
      <>
        <PageHeader title="Hazard" />
        <PageStateMessage
          role="alert"
          icon={<IconAlertTriangle />}
          colour="alert"
          title="Could not load that hazard"
          description="That hazard does not exist."
          recovery={<a href="/safety-files">Back to the safety files</a>}
        />
      </>,
    );

    const alert = await screen.findByRole("alert");

    expect(alert).toBe(screen.getByTestId("page-state-message"));
    expect(alert).not.toHaveAttribute("aria-label");
    expect(alert).toHaveTextContent("That hazard does not exist.");
    expect(alert).toContainElement(
      screen.getByRole("link", { name: "Back to the safety files" }),
    );
  });

  it("shows above the content on a page with no title", async () => {
    renderWithRouter(
      <>
        <PageMessageSlot fallback />
        <p>The page&apos;s content.</p>
        <Message />
      </>,
    );

    const message = await screen.findByText("Linked hazard unavailable");
    const content = screen.getByText("The page's content.");

    expect(
      message.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows where it is written outside a page, as in a story", () => {
    renderWithMantine(
      <>
        <p>Before it.</p>
        <Message />
      </>,
    );

    const before = screen.getByText("Before it.");
    const message = screen.getByText("Linked hazard unavailable");

    expect(
      before.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByTestId("page-state-message")).not.toBeInTheDocument();
  });

  it("takes focus when it appears while the title is scrolled out of view", async () => {
    const user = userEvent.setup();
    renderWithRouter(<PageWithLateMessage />);
    const button = screen.getByRole("button", { name: "Check the link" });

    placeEverythingAt(-600);
    await user.click(button);

    const card = await screen.findByTestId("page-state-message");
    expect(card).toHaveFocus();
    expectDirectlyBelowTitle(card);
  });

  it("scrolls the page up to the title, not to the card, when the title is out of view", async () => {
    const user = userEvent.setup();
    renderWithRouter(<PageWithLateMessage />);
    const button = screen.getByRole("button", { name: "Check the link" });
    const toWindow = vi.spyOn(window, "scrollTo");
    const toCard = vi.spyOn(HTMLElement.prototype, "scrollIntoView");

    placeEverythingAt(-600);
    await user.click(button);

    await waitFor(() => expect(toWindow).toHaveBeenCalled());
    expect(toCard).not.toHaveBeenCalled();
  });

  it("takes focus when the title is hidden under the app's ribbon", async () => {
    const user = userEvent.setup();
    renderWithRouter(
      <>
        <header className="mantine-AppShell-header">Turva</header>
        <PageWithLateMessage />
      </>,
    );
    const button = screen.getByRole("button", { name: "Check the link" });

    // The slot's top is on the screen, 40 pixels down, but the ribbon
    // covers the top 60.
    placeEverythingAt(40);
    const ribbon = document.querySelector<HTMLElement>(".mantine-AppShell-header");
    if (!ribbon) throw new Error("No ribbon");
    vi.spyOn(ribbon, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 60));
    await user.click(button);

    expect(await screen.findByTestId("page-state-message")).toHaveFocus();
  });

  it("only appears, keeping focus, when the title is showing", async () => {
    const user = userEvent.setup();
    renderWithRouter(<PageWithLateMessage />);
    const button = screen.getByRole("button", { name: "Check the link" });

    placeEverythingAt(120);
    await user.click(button);

    const card = await screen.findByTestId("page-state-message");
    expect(card).not.toHaveFocus();
    expect(button).toHaveFocus();
  });

  it("goes away when the part of the page that wrote it does", async () => {
    function Toggle() {
      const [shown, setShown] = useState(true);

      return (
        <>
          <PageHeader title="MIT-001" />
          <button type="button" onClick={() => setShown(false)}>
            Hide
          </button>
          {shown && <Message />}
        </>
      );
    }
    const user = userEvent.setup();
    renderWithRouter(<Toggle />);
    await screen.findByText("Linked hazard unavailable");

    await user.click(screen.getByRole("button", { name: "Hide" }));

    expect(screen.queryByText("Linked hazard unavailable")).not.toBeInTheDocument();
  });

  it("refuses to be drawn inside a pop-up", () => {
    // React reports the error as well as throwing it.
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(() =>
      act(() => {
        renderWithRouter(
          <>
            <PageHeader title="MIT-001" />
            <PopUpModal opened onClose={() => undefined} title="Delegate to a member">
              <Message />
            </PopUpModal>
          </>,
        );
      }),
    ).toThrow(/inside a pop-up/);
  });
});
