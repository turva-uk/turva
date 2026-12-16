import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithMantine } from "@/test/test-utils";
import StateMessage from "./StateMessage";
import {
  IconAlertCircle,
  IconCheck,
  IconClock,
  IconShieldCheck,
  IconUserOff,
} from "@/components/icons/appIcons";

describe("StateMessage Component", () => {
  describe("Rendering", () => {
    it("renders title text", () => {
      renderWithMantine(
        <StateMessage
          icon={<IconUserOff />}
          title="No safety files to show"
          description="There are no safety files in this organisation yet."
        />,
      );
      expect(screen.getByText("No safety files to show")).toBeInTheDocument();
    });

    it("renders description text", () => {
      renderWithMantine(
        <StateMessage
          icon={<IconClock />}
          title="Database is initialising"
          description="The Turva databases are just warming up."
        />,
      );
      expect(screen.getByText("The Turva databases are just warming up.")).toBeInTheDocument();
    });

    it("renders an icon", () => {
      const { container } = renderWithMantine(
        <StateMessage icon={<IconShieldCheck />} title="Test" description="Test description" />,
      );
      const icon = container.querySelector("svg");
      expect(icon).toBeInTheDocument();
    });

    it("renders as state message card", () => {
      const { container } = renderWithMantine(
        <StateMessage
          icon={<IconAlertCircle />}
          title="Error"
          description="Something went wrong"
        />,
      );
      const card = container.querySelector('[data-testid="state-message"]');
      expect(card).toBeInTheDocument();
    });
  });

  describe("Role", () => {
    it("has no live role when given none", () => {
      renderWithMantine(
        <StateMessage icon={<IconClock />} title="Nothing yet" description="No records" />,
      );

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.getByTestId("state-message")).not.toHaveAttribute("aria-label");
    });

    it("is an alert named by its title when given that role", () => {
      renderWithMantine(
        <StateMessage
          icon={<IconAlertCircle />}
          colour="alert"
          title="Safety posts unavailable"
          description="Turva could not read the safety posts."
          role="alert"
        />,
      );

      expect(screen.getByRole("alert", { name: "Safety posts unavailable" })).toHaveTextContent(
        "Turva could not read the safety posts.",
      );
    });
  });

  describe("Focus on show", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");

    afterEach(() => {
      vi.restoreAllMocks();
      if (original) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", original);
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    });

    /** jsdom has no scrolling, so the call is what can be checked. */
    function watchScrolling() {
      const scroll = vi.fn();
      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        writable: true,
        value: scroll,
      });

      return scroll;
    }

    it("takes focus as it appears, named by its title", () => {
      watchScrolling();
      renderWithMantine(
        <StateMessage
          icon={<IconCheck />}
          colour="success"
          title="Roles saved for Alex Example"
          description="Alex Example is now an organisation administrator."
          role="status"
          focusOnShow
        />,
      );

      const message = screen.getByRole("status", { name: "Roles saved for Alex Example" });
      expect(message).toHaveFocus();
      expect(message).toHaveAttribute("tabindex", "-1");
    });

    it("scrolls itself to the top of the view", async () => {
      const scroll = watchScrolling();
      renderWithMantine(
        <StateMessage
          icon={<IconCheck />}
          colour="success"
          title="Invitation revoked"
          description="The invitation can no longer be accepted."
          role="status"
          focusOnShow
        />,
      );

      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
      expect(scroll.mock.contexts[0]).toBe(screen.getByRole("status"));
      expect(scroll.mock.calls[0]?.[0]).toMatchObject({ block: "start" });
    });

    it("scrolls at once, without smoothing, under reduced motion", async () => {
      vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: () => true,
      }));
      const scroll = watchScrolling();
      renderWithMantine(
        <StateMessage
          icon={<IconCheck />}
          colour="success"
          title="Roles saved for Alex Example"
          description="Alex Example is now an organisation administrator."
          role="status"
          focusOnShow
        />,
      );

      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
      expect(scroll.mock.calls[0]?.[0]).toMatchObject({ behavior: "instant" });
    });

    it("takes no focus and no tab stop without it", async () => {
      const scroll = watchScrolling();
      renderWithMantine(
        <StateMessage
          icon={<IconCheck />}
          colour="success"
          title="PDF prepared"
          description="Check your browser downloads."
          role="status"
        />,
      );

      const message = screen.getByRole("status", { name: "PDF prepared" });
      expect(message).not.toHaveFocus();
      expect(message).not.toHaveAttribute("tabindex");
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(scroll).not.toHaveBeenCalled();
    });
  });

  describe("Colour prop", () => {
    it("defaults to info colour when no colour provided", () => {
      const { container } = renderWithMantine(
        <StateMessage icon={<IconClock />} title="Loading" description="Please wait" />,
      );
      const card = container.querySelector('[data-testid="state-message"]');
      expect(card).toBeInTheDocument();
    });

    it("accepts alert colour", () => {
      const { container } = renderWithMantine(
        <StateMessage
          icon={<IconAlertCircle />}
          title="Error loading data"
          description="Something broke"
          colour="alert"
        />,
      );
      const card = container.querySelector('[data-testid="state-message"]');
      expect(card).toBeInTheDocument();
    });

    it("accepts warning colour", () => {
      const { container } = renderWithMantine(
        <StateMessage
          icon={<IconUserOff />}
          title="No safety files"
          description="None found"
          colour="warning"
        />,
      );
      const card = container.querySelector('[data-testid="state-message"]');
      expect(card).toBeInTheDocument();
    });
  });

  describe("Text colour", () => {
    it("uses dark text on the pale update colour", () => {
      // `update` is a pale wash, so the hardcoded white this component
      // used to apply left the text invisible against it. The palette
      // has always carried a `text` value per colour; the component now
      // honours it rather than assuming every colour is saturated.
      renderWithMantine(
        <StateMessage
          colour="update"
          icon={<IconClock />}
          title="Nothing yet"
          description="No records"
        />,
      );

      // The token as written, not the computed colour: jsdom 31 resolves
      // `var()`, and the test DOM does not load Mantine's own variables.
      expect(screen.getByText("Nothing yet").style.color).toBe("var(--status-text-dark)");
    });

    it("keeps white text on a saturated colour", () => {
      renderWithMantine(
        <StateMessage
          colour="info"
          icon={<IconClock />}
          title="Something happened"
          description="A real status"
        />,
      );

      // The token as written, not the computed colour: jsdom 31 resolves
      // `var()`, and the test DOM does not load Mantine's own variables.
      expect(screen.getByText("Something happened").style.color).toBe(
        "var(--mantine-color-white)",
      );
    });
  });

  describe("Description content", () => {
    it("renders JSX description content", () => {
      renderWithMantine(
        <StateMessage
          icon={<IconShieldCheck />}
          title="Problems found"
          description={
            <ul>
              <li>HAZ-003 has no mitigation</li>
            </ul>
          }
        />,
      );
      expect(screen.getByRole("listitem")).toHaveTextContent("HAZ-003 has no mitigation");
    });

    it("renders string description", () => {
      renderWithMantine(
        <StateMessage
          icon={<IconClock />}
          title="Waiting"
          description="This is a plain string"
        />,
      );
      expect(screen.getByText("This is a plain string")).toBeInTheDocument();
    });
  });
});
