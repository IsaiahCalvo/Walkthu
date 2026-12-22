// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { watchLightPopover } from "@/lib/dismiss-rules";
// The page engine loads its own import of Survey's rules after Walkthru's.
import "@/vendor/survey-viewer/src/utils/pencilMode.js";

let stop: (() => void) | undefined;
afterEach(() => stop?.());

it("Escape still reaches Walkthru's open popover once the page engine has loaded", () => {
  const close = vi.fn();
  stop = watchLightPopover({ contains: () => false, close });
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  expect(close).toHaveBeenCalledTimes(1);
  expect(close.mock.calls[0][1]).toBe("escape");
});
