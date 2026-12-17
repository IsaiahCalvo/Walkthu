import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
  Easing: { bezier: (...points: number[]) => ({ points }) },
  LayoutAnimation: { Types: {}, Properties: {}, configureNext: vi.fn() },
}));

import {
  DIALOG_SCALE,
  EASE_IN_POINTS,
  EASE_OUT_POINTS,
  MENU_SHIFT,
  MOTION_MS,
  TOAST_DURATION_MS,
  TOAST_SHIFT,
  enterMs,
  exitMs,
} from "./motion";

const rules = readFileSync(
  resolve(fileURLToPath(import.meta.url), "../../../../../docs/suite/SUITE-RULES.md"),
  "utf8",
);

/** The "Time" cell of a Motion table row, as numbers: "100ms, 80ms" gives [100, 80]. */
function rowTimes(token: string): number[] {
  const row = rules.split("\n").find((line) => line.startsWith(`| \`${token}\``));
  if (!row) throw new Error(`No Motion row for ${token}`);
  const cells = row.split("|").map((cell) => cell.trim());
  return [...cells[3]!.matchAll(/(\d+)ms/g)].map((match) => Number(match[1]));
}

describe("the phone's motion numbers are the suite Motion table (SH-18)", () => {
  it("matches every row of SUITE-RULES Motion", () => {
    expect(rowTimes("--motion-state")).toEqual([MOTION_MS.state]);
    expect(rowTimes("--motion-menu")).toEqual([MOTION_MS.menu, MOTION_MS.menuExit]);
    expect(rowTimes("--motion-dialog")).toEqual([MOTION_MS.dialog, MOTION_MS.dialogExit]);
    expect(rowTimes("--motion-toast")).toEqual([MOTION_MS.toast, MOTION_MS.toastExit]);
    expect(rowTimes("--motion-panel")).toEqual([MOTION_MS.panel]);
    expect(rowTimes("--motion-collapse")).toEqual([MOTION_MS.collapse]);
    expect(rowTimes("--motion-drag")).toEqual([MOTION_MS.drag]);
  });

  it("uses the rule's two curves and its slide and grow distances", () => {
    expect(rules).toContain(`Ease out is \`cubic-bezier(${EASE_OUT_POINTS.join(", ")})\``);
    expect(rules).toContain(`Ease in is \`cubic-bezier(${EASE_IN_POINTS.join(", ")})\``);
    expect(rules).toMatch(new RegExp(`slides ${MENU_SHIFT}px from the side it opens on`));
    expect(rules).toMatch(new RegExp(`It slides ${TOAST_SHIFT}px`));
    expect(rules).toMatch(new RegExp(`grow from ${DIALOG_SCALE}`));
  });

  it("keeps toasts up 3s, or 9s for trouble, and zeroes every time under Reduce motion", () => {
    expect(TOAST_DURATION_MS).toEqual({ info: 3000, success: 3000, warn: 9000, error: 9000 });
    expect(enterMs("dialog", false)).toBe(150);
    expect(exitMs("menu", false)).toBe(80);
    for (const kind of ["menu", "dialog", "toast", "panel"] as const) {
      expect(enterMs(kind, true)).toBe(0);
      expect(exitMs(kind, true)).toBe(0);
    }
  });
});
