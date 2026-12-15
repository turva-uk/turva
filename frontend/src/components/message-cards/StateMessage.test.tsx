import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithMantine } from "@/test/test-utils";
import StateMessage from "./StateMessage";
import {
  IconAlertCircle,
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
