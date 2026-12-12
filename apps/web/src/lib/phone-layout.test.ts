// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DESKTOP_LAYOUT_MEDIA,
  NARROW_DESK_MEDIA,
  PHONE_LAYOUT_MEDIA,
  isPanelsOverlay,
  isPhoneLayout,
  isPhoneScreen,
  subscribePhoneLayout,
} from "./phone-layout";

describe("the phone rule (Survey's layoutMode)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the same media string Survey uses", () => {
    expect(PHONE_LAYOUT_MEDIA).toBe(
      "screen and (max-device-width: 599px), screen and (max-device-height: 599px)",
    );
    expect(DESKTOP_LAYOUT_MEDIA).toBe(
      "screen and (min-device-width: 600px) and (min-device-height: 600px)",
    );
  });

  it("calls a screen a phone when its short side is under 600, either way up", () => {
    expect(isPhoneScreen(390, 844)).toBe(true);
    expect(isPhoneScreen(844, 390)).toBe(true);
    expect(isPhoneScreen(820, 1180)).toBe(false); // iPad
    expect(isPhoneScreen(1440, 900)).toBe(false);
    expect(isPhoneScreen(0, 0)).toBe(false);
    expect(isPhoneScreen(undefined, 500)).toBe(false);
  });

  it("asks matchMedia the one question, never the window width", () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal("matchMedia", matchMedia);
    expect(isPhoneLayout()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith(PHONE_LAYOUT_MEDIA);
  });

  it("listens for the screen to change and stops when asked", () => {
    const add = vi.fn();
    const remove = vi.fn();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: add, removeEventListener: remove }));
    const onChange = () => {};
    const stop = subscribePhoneLayout(onChange);
    expect(add).toHaveBeenCalledWith("change", onChange);
    stop();
    expect(remove).toHaveBeenCalledWith("change", onChange);
  });

  it("lets side panels cover the drawing on a phone or a desktop window too narrow for their room", () => {
    // Two 48 px strips, a 320 px panel and at least 360 px of drawing.
    expect(NARROW_DESK_MEDIA).toBe("(max-width: 775px)");
    const stub = (phone: boolean, narrow: boolean) =>
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === PHONE_LAYOUT_MEDIA ? phone : query === NARROW_DESK_MEDIA ? narrow : false,
      }));
    stub(true, false);
    expect(isPanelsOverlay()).toBe(true);
    stub(false, true);
    expect(isPanelsOverlay()).toBe(true);
    expect(isPhoneLayout()).toBe(false);
    stub(false, false);
    expect(isPanelsOverlay()).toBe(false);
  });

  it("keeps every viewer stylesheet on the same string, never a window width", () => {
    const root = join(__dirname, "..");
    for (const file of [
      "components/viewer/markup-chrome.css",
      "components/viewer/view-card.css",
      "components/viewer/selection/selection-quick-bar.css",
      "components/phone-sheet/phone-sheet.css",
      "components/viewer/viewer-room.css",
    ]) {
      const css = readFileSync(join(root, file), "utf8");
      expect(css, file).not.toMatch(/@media[^{]*\(max-width: (639|767)px\)/);
      expect(css, file).not.toMatch(/@media \(width < 40rem\)/);
    }
  });
});
