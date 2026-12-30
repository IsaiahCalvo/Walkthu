// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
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
      "screen and (max-device-width: 599px) and (pointer: coarse), screen and (max-device-height: 599px) and (pointer: coarse), screen and (max-device-width: 599px) and (hover: none), screen and (max-device-height: 599px) and (hover: none), screen and (max-device-width: 599px) and (any-pointer: coarse) and (max-device-aspect-ratio: 5/9), screen and (max-device-height: 599px) and (any-pointer: coarse) and (min-device-aspect-ratio: 9/5)",
    );
    expect(DESKTOP_LAYOUT_MEDIA).toBe(
      "screen and (min-device-width: 600px) and (min-device-height: 600px), screen and (not (pointer: coarse)) and (not (hover: none)) and (not ((any-pointer: coarse) and ((max-device-aspect-ratio: 5/9) or (min-device-aspect-ratio: 9/5))))",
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

  it("names a phone with a pen or a mouse in every rule that names a phone", () => {
    // A Galaxy Ultra's main pointer is its pen, so "(pointer: coarse)" says no
    // there. A rule left without its second half gives it half a phone layout.
    const web = join(__dirname, "../..");
    const files = [join(web, "index.html")];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name !== "vendor") walk(path);
        } else if (name.endsWith(".css")) files.push(path);
      }
    };
    walk(join(web, "src"));
    for (const file of files) {
      for (const [rule] of readFileSync(file, "utf8").matchAll(/@media[^{]*\{/g)) {
        const count = (text: string) => rule.split(text).length - 1;
        const where = `${file.slice(web.length)} ${rule}`;
        for (const side of ["width", "height"]) {
          for (const half of ["(any-pointer: coarse)", "(hover: none)"]) {
            expect(count(`(max-device-${side}: 599px) and ${half}`), where)
              .toBe(count(`(max-device-${side}: 599px) and (pointer: coarse)`));
          }
        }
        expect(count("(not (pointer: coarse)) and (not (hover: none)) and (not ((any-pointer: coarse)"), where).toBe(count("(not (pointer: coarse))"));
      }
    }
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

  it("never takes a small screen for a phone by its size alone (KAL-1056)", () => {
    // A laptop at 200% has a 960 x 540 screen. Its main pointer is a mouse.
    const web = join(__dirname, "../..");
    const files = [join(web, "index.html"), join(web, "public/phone-gate.js")];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name !== "vendor") walk(path);
        } else if (name.endsWith(".css")) files.push(path);
      }
    };
    walk(join(web, "src"));
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const where = file.slice(web.length);
      expect(source, where).not.toMatch(/max-device-(width|height): 599px\)(?! and \(pointer: coarse\)| and \(hover: none\)| and \(any-pointer: coarse\) and \((max|min)-device-aspect-ratio: )/);
      for (const [rule] of source.matchAll(/@media[^{]*min-device-height: 600px[^{]*\{/g)) {
        expect(rule, where).toContain("screen and (not (pointer: coarse)) and (not (hover: none)) and (not ((any-pointer: coarse) and ((max-device-aspect-ratio: 5/9) or (min-device-aspect-ratio: 9/5))))");
      }
    }
  });

  it("keeps Home, Templates and the viewer on phone:/desk:, never a window-width breakpoint for layout", () => {
    // Survey's one rule: phone or desktop follows the screen. A Tailwind
    // width breakpoint (max-sm:, max-md:, sm:, md:) would swap the layout
    // when a desktop window is dragged narrow, so these folders use the
    // `phone:` and `desk:` variants (globals.css) instead. Touch-target
    // sizing rides `pointer-coarse:` and `phone:`. A desktop window too
    // narrow for two panes is decided in code (useHomeTwoPane), not here.
    const root = join(__dirname, "..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(tsx|ts|css)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path);
      }
    };
    walk(join(root, "components/upload"));
    walk(join(root, "components/viewer"));
    expect(files.length).toBeGreaterThan(50);
    const stray = /(^|[\s"'`{(])(max-sm|max-md|sm|md):[a-z![-]/m;
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const match = source.match(stray);
      expect(match?.[0] ?? null, file.slice(root.length)).toBeNull();
      expect(source, file.slice(root.length)).not.toMatch(/@media \(width < 40rem\)/);
    }
    const globals = readFileSync(join(root, "app/globals.css"), "utf8");
    expect(globals).not.toMatch(/@media \(width < 40rem\)/);
  });
});
