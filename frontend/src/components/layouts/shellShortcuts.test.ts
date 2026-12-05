import { describe, expect, it } from "vitest";
import { SHELL_SHORTCUTS, shellShortcutFor } from "./shellShortcuts";

describe("shell shortcut policy", () => {
  it.each(SHELL_SHORTCUTS)(
    "matches $binding, including Option-modified macOS characters",
    (shortcut) => {
      expect(
        shellShortcutFor(
          new KeyboardEvent("keydown", {
            code: shortcut.code,
            key: "∆",
            altKey: true,
            shiftKey: true,
          }),
        ),
      ).toBe(shortcut.action);
    },
  );

  it.each([
    { altKey: false },
    { shiftKey: false },
    { ctrlKey: true },
    { metaKey: true },
    { repeat: true },
    { isComposing: true },
  ])("ignores unsafe modifier/state overrides: %j", (overrides) => {
    expect(
      shellShortcutFor(
        new KeyboardEvent("keydown", {
          code: "KeyK",
          key: "k",
          altKey: true,
          shiftKey: true,
          ...overrides,
        }),
      ),
    ).toBeNull();
  });

  it("ignores an already handled key", () => {
    const event = new KeyboardEvent("keydown", {
      code: "KeyK",
      altKey: true,
      shiftKey: true,
      cancelable: true,
    });
    event.preventDefault();
    expect(shellShortcutFor(event)).toBeNull();
  });

  it.each([
    "input",
    "textarea",
    "select",
    'div contenteditable="true"',
    'div role="textbox"',
    'div role="combobox"',
  ])("ignores %s editing targets", (markup) => {
    const wrapper = document.createElement("div");
    wrapper.innerHTML = `<${markup}></${markup.split(" ")[0]}>`;
    const target = wrapper.firstElementChild!;
    let result: ReturnType<typeof shellShortcutFor> = "help";
    target.addEventListener("keydown", (event) => {
      result = shellShortcutFor(event as KeyboardEvent);
    });
    target.dispatchEvent(
      new KeyboardEvent("keydown", { code: "KeyK", altKey: true, shiftKey: true }),
    );
    expect(result).toBeNull();
  });
});
