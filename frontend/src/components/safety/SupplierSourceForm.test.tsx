import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import SupplierSourceForm from "./SupplierSourceForm";
import { supplierSourceProblems } from "./supplierSource";

const WORD = new File(["PK"], "EXR CSCR v3.1 FINAL.docx", {
  type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
});

async function fillIn(container: HTMLElement) {
  await userEvent.type(screen.getByLabelText(/Document title/), "ExampleRecord safety case");
  await userEvent.type(
    screen.getByRole("textbox", { name: /^Supplier$/ }),
    "Example Supplier Ltd (fictional)",
  );
  const input = container.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) throw new Error("No file input");
  Object.defineProperty(input, "files", { value: [WORD] });
  fireEvent.change(input);
  await screen.findByText("Chosen: EXR CSCR v3.1 FINAL.docx");
}

describe("SupplierSourceForm", () => {
  it("asks for the title as the supplier gives it, with no helper text", () => {
    renderWithMantine(<SupplierSourceForm onSubmit={vi.fn()} onCancel={vi.fn()} />);

    const title = screen.getByRole("textbox", { name: /^Document title as per the supplier/ });
    expect(title).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText("As the document gives it.")).toBeNull();
  });

  it("sends nothing until the no patient data confirmation is ticked", async () => {
    const onSubmit = vi.fn();
    const { container } = renderWithMantine(
      <SupplierSourceForm onSubmit={onSubmit} onCancel={vi.fn()} />,
    );
    await fillIn(container);

    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Confirm the document holds no patient data.")).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("This document holds no patient data"));
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    const [input, file, confirmClash] = onSubmit.mock.calls[0] ?? [];
    expect(input).toMatchObject({
      title: "ExampleRecord safety case",
      supplier: "Example Supplier Ltd (fictional)",
      no_patient_data: true,
    });
    // The upload no longer asks why the document is in the file.
    expect(input).not.toHaveProperty("reason");
    expect(file).toBe(WORD);
    expect(confirmClash).toBe(false);
  });

  it("asks for confirmation before keeping a second copy of a version", async () => {
    const onSubmit = vi.fn();
    const { container } = renderWithMantine(
      <SupplierSourceForm onSubmit={onSubmit} onCancel={vi.fn()} clashWith={["SRC-001"]} />,
    );
    await fillIn(container);
    await userEvent.click(screen.getByLabelText("This document holds no patient data"));

    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(onSubmit).not.toHaveBeenCalled();

    await userEvent.click(screen.getByLabelText("Keep it beside SRC-001"));
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.anything(), WORD, true));
  });

  it("shows the server's message for a field", () => {
    renderWithMantine(
      <SupplierSourceForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        fieldErrors={{
          file: "This is an old Word document (.doc), even if its name ends in .docx.",
        }}
      />,
    );

    expect(
      screen.getByText("This is an old Word document (.doc), even if its name ends in .docx."),
    ).toBeInTheDocument();
  });

  it("lists what is missing", () => {
    expect(
      Object.keys(
        supplierSourceProblems(
          {
            title: " ",
            supplier: "",
            supplier_reference: "",
            supplier_version: "",
            supplier_date: "",
            no_patient_data: false,
          },
          null,
        ),
      ).sort(),
    ).toEqual(["file", "no_patient_data", "supplier", "title"]);
  });

  it("keeps the drop zone's label short, naming a long file on its own line", async () => {
    // The pill cannot wrap, so a long name inside it would push it off a
    // phone's screen. The name goes beneath it, where it can wrap.
    const long = new File(["PK"], `${"a".repeat(120)}.docx`, { type: WORD.type });
    const { container } = renderWithMantine(
      <SupplierSourceForm onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    const input = container.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) throw new Error("No file input");

    Object.defineProperty(input, "files", { value: [long] });
    fireEvent.change(input);

    expect(await screen.findByText(`Chosen: ${long.name}`)).toBeInTheDocument();
    expect(screen.getByText("Drop another file, or click to choose one")).toBeInTheDocument();
  });
});

describe("telling the page when the form has changed", () => {
  function withDraftChange(readOnly = false) {
    const onDraftChange = vi.fn<(changed: boolean) => void>();
    const onSubmit = vi.fn();

    renderWithMantine(
      <SupplierSourceForm
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        onDraftChange={onDraftChange}
        readOnly={readOnly}
      />,
    );

    return { onDraftChange, onSubmit };
  }

  it("says nothing as it opens", () => {
    const { onDraftChange } = withDraftChange();

    expect(onDraftChange).not.toHaveBeenCalled();
  });

  it("says changed on a detail, and unchanged once it is deleted", async () => {
    const { onDraftChange } = withDraftChange();
    const title = screen.getByLabelText(/Document title/);

    await userEvent.type(title, "x");
    expect(onDraftChange).toHaveBeenLastCalledWith(true);

    await userEvent.type(title, "{Backspace}");
    expect(onDraftChange).toHaveBeenLastCalledWith(false);
  });

  it("counts the tick, and a chosen file, as a change", async () => {
    const { onDraftChange } = withDraftChange();

    await userEvent.click(screen.getByLabelText("This document holds no patient data"));
    expect(onDraftChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByLabelText("This document holds no patient data"));
    expect(onDraftChange).toHaveBeenLastCalledWith(false);

    const input = document.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) throw new Error("No file input");
    Object.defineProperty(input, "files", { value: [WORD] });
    fireEvent.change(input);

    await waitFor(() => expect(onDraftChange).toHaveBeenLastCalledWith(true));
  });

  it("holds every field and Upload when read only", async () => {
    const { onSubmit } = withDraftChange(true);

    expect(screen.getByLabelText(/Document title/)).toHaveAttribute("readonly");
    expect(screen.getByLabelText("This document holds no patient data")).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));

    expect(onSubmit).not.toHaveBeenCalled();
  });
});
