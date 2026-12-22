import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { getGuidanceNote, renderWithMantine } from "@/test/test-utils";
import {
  SAMPLE_EXTRAS,
  SAMPLE_EXTRAS_FOR_CSO,
  SAMPLE_HAZARDS,
  SAMPLE_HEAD,
  SAMPLE_POSTS,
} from "@/test/safetyFile";
import type { SafetyFileExtras } from "@/lib/safety";
import OfficerList from "./OfficerList";
import SignOffPanel from "./SignOffPanel";
import WorkshopForm from "./WorkshopForm";

describe("proposed workflow boundaries (TH-001/TH-004/TH-005/TH-009)", () => {
  it("does not treat a supplied registration-verified flag as a professional-register check", () => {
    renderWithMantine(
      <OfficerList posts={[{ ...SAMPLE_POSTS[0]!, registration_verified: true }]} />,
    );
    expect(screen.getByText("GMC 7654321, not verified")).toBeInTheDocument();
    expect(getGuidanceNote("Unsupported verification claim")).toHaveTextContent(
      /does not check professional registers/i,
    );
  });

  it("does not turn an incomplete holder identity into a vacant post", () => {
    renderWithMantine(<OfficerList posts={[{ ...SAMPLE_POSTS[0]!, holder_name: null }]} />);
    expect(screen.queryByText("Vacant")).not.toBeInTheDocument();
    expect(getGuidanceNote("Post holder unavailable")).toHaveTextContent(
      /Recorded identity: .*; name: Not supplied\./,
    );
  });

  it("does not replace missing sign-off information with a claim that nothing was signed", () => {
    renderWithMantine(
      <SignOffPanel file={SAMPLE_EXTRAS} head={SAMPLE_HEAD} onSign={vi.fn()} />,
    );
    // Worked out as the panel opens, so it is standing guidance, not an interruption.
    expect(getGuidanceNote("Sign-off proposal unavailable")).toHaveTextContent(
      /sign-off information.*unavailable/i,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Not yet signed.")).not.toBeInTheDocument();
  });

  it.each([null, "short-head"])(
    "refuses a sign-off proposal without a full opened version: %s",
    (head) => {
      renderWithMantine(
        <SignOffPanel file={SAMPLE_EXTRAS_FOR_CSO} head={head} onSign={vi.fn()} />,
      );
      expect(
        screen.queryByRole("button", { name: "Approve the safety case" }),
      ).not.toBeInTheDocument();
      expect(getGuidanceNote("Sign-off proposal unavailable")).toHaveTextContent(
        /source version/i,
      );
    },
  );

  it("sends the version displayed when the sign-off confirmation opened", async () => {
    const onSign = vi.fn().mockResolvedValue(undefined);
    renderWithMantine(
      <SignOffPanel file={SAMPLE_EXTRAS_FOR_CSO} head={SAMPLE_HEAD} onSign={onSign} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Approve the safety case" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(SAMPLE_HEAD);
    await userEvent.type(screen.getByLabelText("Authenticator code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(onSign).toHaveBeenCalledExactlyOnceWith("approved", "123456", SAMPLE_HEAD),
    );
  });

  it.each(["version", "file", "permission", "handler"])(
    "does not rebind an open confirmation after a changed %s",
    async (changed) => {
      const onSign = vi.fn().mockResolvedValue(undefined);
      const replacement = vi.fn().mockResolvedValue(undefined);
      const props = { file: SAMPLE_EXTRAS_FOR_CSO, head: SAMPLE_HEAD, onSign };
      const { rerender } = renderWithMantine(<SignOffPanel {...props} />);
      await userEvent.click(screen.getByRole("button", { name: "Approve the safety case" }));
      await userEvent.type(screen.getByLabelText("Authenticator code"), "123456");
      rerender(
        <SignOffPanel
          {...props}
          head={changed === "version" ? "b".repeat(40) : SAMPLE_HEAD}
          file={
            changed === "file"
              ? {
                  ...props.file,
                  safety_file: { ...props.file.safety_file, slug: "another-file" },
                }
              : changed === "permission"
                ? { ...props.file, sign_offs: { ...props.file.sign_offs!, can_approve: false } }
                : props.file
          }
          onSign={changed === "handler" ? replacement : onSign}
        />,
      );
      await userEvent.click(screen.getByRole("button", { name: "Approve" }));
      expect(onSign).not.toHaveBeenCalled();
      expect(replacement).not.toHaveBeenCalled();
      expect(await screen.findByText(/confirmation context has changed/i)).toBeInTheDocument();
    },
  );

  it("does not revive an open confirmation when a revoked permission returns", async () => {
    const onSign = vi.fn().mockResolvedValue(undefined);
    const props = { file: SAMPLE_EXTRAS_FOR_CSO, head: SAMPLE_HEAD, onSign };
    const { rerender } = renderWithMantine(<SignOffPanel {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Approve the safety case" }));
    await userEvent.type(screen.getByLabelText("Authenticator code"), "123456");
    rerender(
      <SignOffPanel
        {...props}
        file={{ ...props.file, sign_offs: { ...props.file.sign_offs!, can_approve: false } }}
      />,
    );
    rerender(<SignOffPanel {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onSign).not.toHaveBeenCalled();
    expect(await screen.findByText(/confirmation context has changed/i)).toBeInTheDocument();
  });

  it("retains a pending sign-off request gate when its context changes", async () => {
    let finish!: () => void;
    const onSign = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const props = { file: SAMPLE_EXTRAS_FOR_CSO, head: SAMPLE_HEAD, onSign };
    const { rerender } = renderWithMantine(<SignOffPanel {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Approve the safety case" }));
    await userEvent.type(screen.getByLabelText("Authenticator code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(onSign).toHaveBeenCalledTimes(1));
    rerender(<SignOffPanel {...props} head={"c".repeat(40)} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onSign).toHaveBeenCalledExactlyOnceWith("approved", "123456", SAMPLE_HEAD);
    await act(async () => finish());
  });

  it("retains every supplied sign-off reference without inferring its chronology or signer", () => {
    const tags = ["approved/2026-2-01", "approved/2026-11-07"];
    const file: SafetyFileExtras = {
      ...SAMPLE_EXTRAS_FOR_CSO,
      status: "approved",
      sign_offs: { ...SAMPLE_EXTRAS_FOR_CSO.sign_offs!, can_approve: false, tags },
    };
    renderWithMantine(<SignOffPanel file={file} head={SAMPLE_HEAD} onSign={vi.fn()} />);
    for (const tag of tags) expect(screen.getByText(tag, { exact: true })).toBeInTheDocument();
    expect(
      screen.queryByText(/Signed for the file as it stands|Last signed as/),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/tag names do not establish/i)).toBeInTheDocument();
  });

  it("blocks pending changes, cancellation and native submission for a workshop", async () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    renderWithMantine(
      <WorkshopForm
        hazards={SAMPLE_HAZARDS}
        today="2026-11-07"
        onSubmit={onSubmit}
        onCancel={onCancel}
        saving
      />,
    );
    expect(screen.getByLabelText(/Attendees/)).toHaveAttribute("readonly");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.submit(screen.getByRole("form"));
    expect(onCancel).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not submit a non-canonical workshop date", async () => {
    const onSubmit = vi.fn();
    renderWithMantine(
      <WorkshopForm hazards={[]} today="2026-02-30" onSubmit={onSubmit} onCancel={vi.fn()} />,
    );
    await userEvent.type(screen.getByLabelText(/Attendees/), "Fictional officer");
    await userEvent.click(screen.getByRole("button", { name: "Record workshop" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Held on/)).toHaveAttribute("aria-invalid", "true");
  });

  it("associates the missing workshop attendees error with its field", async () => {
    renderWithMantine(
      <WorkshopForm hazards={[]} today="2026-11-07" onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Record workshop" }));
    expect(screen.getByLabelText(/Attendees/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Attendees/)).toHaveAccessibleDescription(/Name at least one/);
  });

  it("revokes native submission without discarding the workshop draft", async () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    const render = (readOnly: boolean) => (
      <WorkshopForm
        hazards={SAMPLE_HAZARDS}
        today="2026-11-07"
        onSubmit={onSubmit}
        onCancel={onCancel}
        readOnly={readOnly}
      />
    );
    const { rerender } = renderWithMantine(render(false));
    await userEvent.type(screen.getByLabelText(/Attendees/), "Retained proposed evidence");
    rerender(render(true));
    expect(screen.getByLabelText(/Attendees/)).toHaveValue("Retained proposed evidence");
    expect(screen.getByLabelText(/Attendees/)).toHaveAttribute("readonly");
    expect(screen.getByLabelText(/Attendees/)).not.toBeDisabled();
    fireEvent.submit(screen.getByRole("form"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("retains unavailable selected workshop hazards and refuses a native submit", async () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    const props = { hazards: SAMPLE_HAZARDS, today: "2026-11-07", onSubmit, onCancel };
    const { rerender } = renderWithMantine(<WorkshopForm {...props} />);
    await userEvent.type(screen.getByLabelText(/Attendees/), "Fictional officer");
    await userEvent.click(screen.getByRole("combobox", { name: "Hazards it raised" }));
    await userEvent.click(
      screen.getByRole("option", { name: new RegExp(`^${SAMPLE_HAZARDS[0]!.id}:`) }),
    );
    rerender(<WorkshopForm {...props} hazards={[]} />);
    expect(
      screen.getByRole("alert", { name: "Selected hazards unavailable" }),
    ).toBeInTheDocument();
    const selected = screen
      .getAllByText(`${SAMPLE_HAZARDS[0]!.id}: unavailable`)
      .find((label) => !label.closest('[role="listbox"]'));
    expect(selected).toBeVisible();
    fireEvent.submit(screen.getByRole("form"));
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("combobox", { name: "Hazards it raised" }));
    await userEvent.keyboard("{Backspace}");
    expect(
      screen.queryByRole("alert", { name: "Selected hazards unavailable" }),
    ).not.toBeInTheDocument();
    fireEvent.submit(screen.getByRole("form"));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      held_on: "2026-11-07",
      attendees: ["Fictional officer"],
      hazards: [],
      notes: "",
    });
  });

  it.each([
    { ...SAMPLE_EXTRAS_FOR_CSO, status: "unknown" as SafetyFileExtras["status"] },
    {
      ...SAMPLE_EXTRAS_FOR_CSO,
      sign_offs: { ...SAMPLE_EXTRAS_FOR_CSO.sign_offs!, can_accept: true },
    },
    { ...SAMPLE_EXTRAS_FOR_CSO, posts: [] },
    {
      ...SAMPLE_EXTRAS_FOR_CSO,
      status: "accepted" as const,
      sign_offs: { ...SAMPLE_EXTRAS_FOR_CSO.sign_offs!, can_approve: false },
    },
  ])("does not offer sign-off actions for contradictory reported context", (file) => {
    renderWithMantine(<SignOffPanel file={file} head={SAMPLE_HEAD} onSign={vi.fn()} />);
    expect(getGuidanceNote("Sign-off proposal unavailable")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Approve the safety case" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Accept the residual risk" }),
    ).not.toBeInTheDocument();
  });

  it("distinguishes unavailable safety posts from an empty supplied list", () => {
    renderWithMantine(<OfficerList posts={[]} error="Safety posts could not be read" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Safety posts could not be read");
    expect(screen.queryByText("Vacant")).not.toBeInTheDocument();
    expect(screen.queryByText("No safety posts were supplied.")).not.toBeInTheDocument();
  });
});
