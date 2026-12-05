/** One registry for the shell's bindings and their keyboard-help descriptions. */
export const SHELL_SHORTCUTS = [
  {
    action: "navigation",
    code: "KeyM",
    key: "m",
    binding: "Alt+Shift+M",
    label: "Alt + Shift + M",
    description: "Open navigation when the side menu is collapsed",
  },
  {
    action: "help",
    code: "KeyK",
    key: "k",
    binding: "Alt+Shift+K",
    label: "Alt + Shift + K",
    description: "Open keyboard help",
  },
] as const;

/** Never take a typing, composing, repeated or already-handled keystroke. */
export function shellShortcutFor(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    !event.altKey ||
    !event.shiftKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return null;

  if (
    event.target instanceof Element &&
    event.target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]',
    )
  )
    return null;

  // Option changes the character on macOS; the physical letter still works.
  return (
    SHELL_SHORTCUTS.find(
      (shortcut) =>
        event.code === shortcut.code ||
        (!event.code && event.key.toLowerCase() === shortcut.key),
    )?.action ?? null
  );
}
