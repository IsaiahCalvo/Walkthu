// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EASE_IN, EASE_OUT, MOTION_MS } from "./motion";
import { readGlobalsCss } from "../test/globals-css";

const css = readGlobalsCss();

const CSS_NAME: Record<keyof typeof MOTION_MS, string> = {
  state: "--motion-state",
  menu: "--motion-menu",
  menuExit: "--motion-menu-exit",
  dialog: "--motion-dialog",
  dialogExit: "--motion-dialog-exit",
  toast: "--motion-toast",
  toastExit: "--motion-toast-exit",
  panel: "--motion-panel",
  panelExit: "--motion-panel-exit",
  collapse: "--motion-collapse",
  drag: "--motion-drag",
  glide: "--motion-glide",
  screen: "--motion-screen",
  screenExit: "--motion-screen-exit",
};

describe("JS motion times (KAL-865)", () => {
  it("match the CSS motion names in globals.css", () => {
    for (const [key, name] of Object.entries(CSS_NAME)) {
      expect(css, name).toContain(`${name}: ${MOTION_MS[key as keyof typeof MOTION_MS]}ms;`);
    }
    expect(css).toContain(`--ease-out: ${EASE_OUT};`);
    expect(css).toContain(`--ease-in: ${EASE_IN};`);
  });
});
