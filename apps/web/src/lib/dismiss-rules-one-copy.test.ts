// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { watchLightPopover } from "./dismiss-rules";

describe("dismiss rules with Survey's page engine loaded", () => {
  let stop = () => {};
  afterEach(() => stop());

  it("Escape still closes Walkthru's open menu after the engine loads its rules", async () => {
    // The engine's door into the rules (PdfjsViewerContainer imports it).
    await import("@/vendor/survey-viewer/src/utils/pencilMode.js");
    const close = vi.fn();
    stop = watchLightPopover({ contains: () => false, close });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(close).toHaveBeenCalledWith(expect.anything(), "escape");
  });
});
