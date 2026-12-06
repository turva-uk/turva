import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithMantine } from "@/test/test-utils";
import EmailFrame from "./EmailFrame";
import { boxInFrame, findLink } from "./frameBox";
import { renderedEmail } from "./renderedEmails";

/** A DOMRect of the given place and size. */
function rect(left: number, top: number, width: number, height: number): DOMRect {
  return new DOMRect(left, top, width, height);
}

describe("boxInFrame", () => {
  it("gives the link's place as fractions of the frame, border included", () => {
    const box = boxInFrame(rect(99, 49, 200, 50), { width: 1002, height: 502 }, 1);

    expect(box).toEqual({ x: 100 / 1002, y: 50 / 502, width: 200 / 1002, height: 50 / 502 });
  });

  it("keeps every fraction between 0 and 1", () => {
    const box = boxInFrame(rect(-20, 900, 2000, 50), { width: 1000, height: 500 }, 0);

    expect(box).toEqual({ x: 0, y: 1, width: 1, height: 0.1 });
  });

  it("gives nothing for a frame or link not laid out yet", () => {
    expect(boxInFrame(rect(0, 0, 10, 10), { width: 0, height: 0 }, 0)).toBeNull();
    expect(boxInFrame(rect(0, 0, 0, 0), { width: 100, height: 100 }, 0)).toBeNull();
  });
});

describe("findLink", () => {
  it("finds the link by its text", () => {
    const doc = new DOMParser().parseFromString(
      renderedEmail("organisation-invitation").html,
      "text/html",
    );

    expect(findLink(doc, "Open your invitation")?.className).toBe("em-button-link");
    expect(findLink(doc, "No such link")).toBeNull();
  });
});

describe("EmailFrame", () => {
  it("shows the email in a sandboxed frame named by its subject", () => {
    const email = renderedEmail("organisation-invitation");

    renderWithMantine(<EmailFrame email={email} />);

    const frame = screen.getByTitle(email.subject);

    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("sandbox", "allow-same-origin");
    expect(frame.getAttribute("srcdoc")).toContain("Open your invitation");
  });
});
