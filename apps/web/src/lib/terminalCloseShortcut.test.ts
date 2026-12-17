import { describe, expect, it } from "vite-plus/test";

import type { ResolvedKeybindingsConfig } from "@t3tools/contracts";

import {
  preventRepeatedTerminalCloseShortcut,
  preventTerminalCloseShortcut,
  type TerminalCloseShortcutEvent,
} from "./terminalCloseShortcut";

const keybindings = [
  {
    command: "terminal.close",
    shortcut: {
      key: "w",
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      modKey: true,
    },
    whenAst: { type: "identifier", name: "terminalFocus" },
  },
] satisfies ResolvedKeybindingsConfig;

type KeyboardEventOverrides = Partial<
  Pick<
    TerminalCloseShortcutEvent,
    "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "repeat"
  >
>;

function keyboardEvent(
  overrides: KeyboardEventOverrides = {},
): TerminalCloseShortcutEvent & { readonly defaultPrevented: boolean } {
  let defaultPrevented = false;
  return {
    key: "w",
    code: "KeyW",
    metaKey: false,
    ctrlKey: true,
    shiftKey: false,
    altKey: false,
    repeat: false,
    ...overrides,
    preventDefault: () => {
      defaultPrevented = true;
    },
    get defaultPrevented() {
      return defaultPrevented;
    },
  };
}

describe("terminal close shortcut guards", () => {
  it("keeps held close repeats from closing the browser after the last terminal unmounts", () => {
    const firstPress = keyboardEvent({ metaKey: true, ctrlKey: false });
    expect(preventTerminalCloseShortcut(firstPress, keybindings, "MacIntel")).toBe(true);

    let browserCloseCount = 0;
    for (const repeat of [true, true, true]) {
      const event = keyboardEvent({ metaKey: true, ctrlKey: false, repeat });
      preventRepeatedTerminalCloseShortcut(event, keybindings, "MacIntel");
      if (!event.defaultPrevented) browserCloseCount += 1;
    }

    expect(browserCloseCount).toBe(0);
    expect(
      preventRepeatedTerminalCloseShortcut(
        keyboardEvent({ metaKey: true, ctrlKey: false }),
        keybindings,
        "MacIntel",
      ),
    ).toBe(false);
  });

  it("leaves a non-repeated window close and unrelated repeats alone", () => {
    const deliberateWindowClose = keyboardEvent({
      metaKey: true,
      ctrlKey: false,
      repeat: false,
    });
    const unrelatedRepeat = keyboardEvent({
      metaKey: true,
      ctrlKey: false,
      key: "q",
      code: "KeyQ",
      repeat: true,
    });

    expect(
      preventRepeatedTerminalCloseShortcut(deliberateWindowClose, keybindings, "MacIntel"),
    ).toBe(false);
    expect(deliberateWindowClose.defaultPrevented).toBe(false);
    expect(preventRepeatedTerminalCloseShortcut(unrelatedRepeat, keybindings, "MacIntel")).toBe(
      false,
    );
    expect(unrelatedRepeat.defaultPrevented).toBe(false);
  });

  it("leaves plain Ctrl+W to a focused terminal on Windows and Linux", () => {
    const ctrlW = keyboardEvent();
    expect(preventTerminalCloseShortcut(ctrlW, keybindings, "Linux x86_64")).toBe(false);
    expect(ctrlW.defaultPrevented).toBe(false);
  });
});
