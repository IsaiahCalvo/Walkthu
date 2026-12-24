// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readGlobalsCss } from "../test/globals-css";

// The suite's shared motion times (docs/suite/SUITE-RULES.md, Motion).
const MOTION = {
  "--motion-state": "150ms",
  "--motion-menu": "100ms",
  "--motion-menu-exit": "80ms",
  "--motion-dialog": "150ms",
  "--motion-dialog-exit": "120ms",
  "--motion-toast": "150ms",
  "--motion-toast-exit": "120ms",
  "--motion-panel": "200ms",
  "--motion-collapse": "300ms",
  "--motion-drag": "200ms",
  // The phone sheet's arc (Survey's useMobileSheetMotion).
  "--motion-sheet": "260ms",
  "--motion-sheet-exit": "220ms",
};

const css = readGlobalsCss();
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("shared motion names", () => {
  it("writes no literal sheet time that Reduce motion could not set to 0", () => {
    const files = [
      "../components/viewer/floor-rail.tsx",
      "../components/viewer/pin-layer/pin-sidebar-styles.ts",
      "../components/phone-sheet/phone-sheet.css",
    ];
    for (const file of files) {
      const source = read(file);
      expect(source, file).not.toMatch(/duration-\[(?:220|260)ms\]/);
      expect(source, file).not.toMatch(/opacity (?:220|260)ms/);
    }
    expect(css).not.toMatch(/opacity (?:220|260)ms/);
  });

  it("defines every name in the suite Motion table, with its time", () => {
    for (const [name, time] of Object.entries(MOTION)) {
      expect(css, name).toContain(`${name}: ${time};`);
    }
    expect(css).toContain("--ease-out: cubic-bezier(0.33, 1, 0.68, 1);");
    expect(css).toContain("--ease-in: cubic-bezier(0.32, 0, 0.67, 0);");
  });

  it("sets every motion time to 0 under Reduce motion", () => {
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)]
      .map((m) => m[1])
      .join("\n");
    for (const name of Object.keys(MOTION)) {
      expect(reduced, name).toContain(`${name}: 0ms;`);
    }
  });

  it("dialogs, toasts and menus open on their shared times", () => {
    const dialog = read("../components/dialog-look.ts");
    expect(dialog).toContain("[animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)]");
    expect(dialog).toContain("[animation:wt-dialog-in_var(--motion-dialog)_var(--ease-out)]");
    expect(read("../components/toast-look.ts")).toContain(
      "[animation:wt-toast-in_var(--motion-toast)_var(--ease-out)]",
    );
    expect(read("../components/viewer/markup-chrome.css")).toContain(
      "animation: chrome-menu-in var(--motion-menu) var(--ease-out);",
    );
  });

  it("side panels move on the panel time", () => {
    expect(read("../components/viewer/zoom-controls.tsx")).toContain("duration-[var(--motion-panel)] ease-[var(--ease-out)]");
    // Both rails' panels slide on Survey's own animation, with the page.
    for (const path of [
      "../components/viewer/floor-rail.tsx",
      "../components/viewer/pin-layer/global-workspace-rail.tsx",
    ]) {
      expect(read(path), path).toContain('data-panel-glide-sync=""');
    }
    // #911: the viewer's Notes slot and pin sidebar slot no longer animate
    // width or right; the panel glide moves them on MOTION_MS.panel with
    // EASE_OUT (lib/panel-glide.ts, checked in panel-glide-911.test.tsx).
    const viewer = read("../components/viewer/walkthrough-viewer.tsx");
    expect(viewer).not.toMatch(/transition-\[(width|right)\]/);
    expect(viewer).toContain('data-panel-glide="clip"');
    expect(viewer).toContain('data-panel-glide="move"');
    expect(read("../lib/panel-glide.ts")).toMatch(/duration: MOTION_MS\.panel,\s*easing: EASE_OUT,/);
  });
});
