// @vitest-environment jsdom
/**
 * #684: the phone controls Lens measured under 44px take Survey's touch sizes:
 * Layers (LayersPanel.css: 36px on a touch screen, 44px on a phone), the tool
 * pills' menu rows (touchTargets.css --chrome-menu-row-h: 44px), and the
 * Notes bar's buttons (44px, a finger's size). Selection handles were already
 * Survey's: an 11px dot with a 44px pad for a finger (markup-chrome.css).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LayersPanel } from "./floor-rail-layers-panel";
import {
  TIPTAP_TOOLBAR_BTN_CLASS,
  TIPTAP_TOOLBAR_DONE_BTN_CLASS,
  TIPTAP_TOOLBAR_HEIGHT_FULL,
} from "./pin-layer/tiptap-editor-styles";

const root = join(__dirname, "../..");

describe("phone touch sizes (#684)", () => {
  afterEach(() => cleanup());

  it("Layers buttons are 44px on a phone and 36px on a touch screen", () => {
    render(<LayersPanel walkthroughId="w-684" />);
    const add = screen.getByRole("button", { name: /Add layer/ });
    expect(add.className).toContain("phone:h-11");
    expect(add.className).toContain("desk:pointer-coarse:h-9");
    const rowButtons = [...document.querySelectorAll<HTMLElement>("[data-layer-id] button:not([role='radio'])")];
    expect(rowButtons.length).toBeGreaterThan(0);
    for (const button of rowButtons) {
      expect(button.className).toContain("phone:h-11");
      expect(button.className).toContain("phone:w-11");
      expect(button.className).toContain("desk:pointer-coarse:w-9");
    }
  });

  it("the tool pills' menu rows are 44px on a touch screen or a phone", () => {
    const css = readFileSync(join(root, "app/globals.css"), "utf8");
    expect(css).toMatch(
      /@media \(pointer: coarse\), screen and \(max-device-width: 599px\), screen and \(max-device-height: 599px\) \{\s*html:root \{\s*--chrome-menu-row-h: 44px;/,
    );
  });

  it("the Notes bar's buttons are 44px on a touch screen or a phone", () => {
    for (const cls of [TIPTAP_TOOLBAR_BTN_CLASS]) {
      expect(cls).toContain("pointer-coarse:h-11 pointer-coarse:w-11");
      expect(cls).toContain("phone:h-11 phone:w-11");
    }
    expect(TIPTAP_TOOLBAR_DONE_BTN_CLASS).toContain("phone:h-11");
    expect(TIPTAP_TOOLBAR_HEIGHT_FULL).toContain("phone:min-h-12");
  });
});
