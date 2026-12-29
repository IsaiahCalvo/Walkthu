// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isKeyBlockedWhileMarksHidden,
  marksHidden,
  setMarksHidden,
  subscribeMarksHidden,
  useMarksHiddenGuard,
} from "./marks-hidden";
import { MarksHiddenChip } from "./marks-hidden-chip";
import { ViewToolButtons } from "./view-strip-menu";

const flags = new Set<string>(["suite-match"]);
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

afterEach(() => {
  cleanup();
  act(() => setMarksHidden(false));
  flags.add("suite-match");
});

function key(init: KeyboardEventInit, target: EventTarget = document.body) {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe("Hide all marks (Nightly suite-match)", () => {
  it("one switch: the root carries data-marks-hidden and listeners hear it", () => {
    const heard: boolean[] = [];
    const stop = subscribeMarksHidden(() => heard.push(marksHidden()));
    setMarksHidden(true);
    expect(document.documentElement.hasAttribute("data-marks-hidden")).toBe(true);
    setMarksHidden(true);
    setMarksHidden(false);
    expect(document.documentElement.hasAttribute("data-marks-hidden")).toBe(false);
    expect(heard).toEqual([true, false]);
    stop();
  });

  it("hides the stroke layer, the imported PDF marks and the Nodes (#851)", () => {
    const css = readFileSync(join(__dirname, "marks-hidden.css"), "utf8");
    expect(css).toContain("html[data-marks-hidden] svg[data-stroke-layer-page]");
    expect(css).toContain("html[data-marks-hidden] [data-pdf-imported-annotation-layer]");
    expect(css).toMatch(/visibility: hidden !important/);
    expect(css).toContain("html[data-marks-hidden] [data-pin-id]");
    // The page comments' pins stood on the drawing with everything else gone.
    expect(css).toContain("html[data-marks-hidden] [data-page-pin-anchor]");
  });

  it("blocks Survey's keys, and leaves typing alone", () => {
    const base = { ctrlKey: false, metaKey: false, target: document.body };
    expect(isKeyBlockedWhileMarksHidden({ ...base, key: "Delete" })).toBe(true);
    expect(isKeyBlockedWhileMarksHidden({ ...base, key: "Backspace" })).toBe(true);
    for (const k of ["a", "x", "d", "v", "g", "l", "A"]) {
      expect(isKeyBlockedWhileMarksHidden({ ...base, key: k, metaKey: true })).toBe(true);
      expect(isKeyBlockedWhileMarksHidden({ ...base, key: k, ctrlKey: true })).toBe(true);
    }
    expect(isKeyBlockedWhileMarksHidden({ ...base, key: "z", metaKey: true })).toBe(false);
    expect(isKeyBlockedWhileMarksHidden({ ...base, key: "a" })).toBe(false);
    const input = document.createElement("input");
    expect(isKeyBlockedWhileMarksHidden({ ...base, key: "Backspace", target: input })).toBe(false);
  });

  it("the guard stops those keys only while hidden, and leaving shows the marks", () => {
    const { unmount } = renderHook(() => useMarksHiddenGuard(true));
    expect(key({ key: "Delete" }).defaultPrevented).toBe(false);
    act(() => setMarksHidden(true));
    expect(key({ key: "Delete" }).defaultPrevented).toBe(true);
    expect(key({ key: "a", metaKey: true }).defaultPrevented).toBe(true);
    expect(key({ key: "z", metaKey: true }).defaultPrevented).toBe(false);
    unmount();
    expect(marksHidden()).toBe(false);
  });

  it("the chip says the marks are hidden, and Show brings them back", () => {
    render(<MarksHiddenChip />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => setMarksHidden(true));
    expect(screen.getByRole("status").textContent).toBe("Marks and Nodes hiddenShow");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(marksHidden()).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("the View card's eye switches them, and closes while they are hidden", async () => {
    render(<ViewToolButtons calm />);
    await act(async () => {});
    const eye = screen.getByRole("button", { name: "Hide all marks" });
    expect(eye.getAttribute("aria-pressed")).toBe("false");
    expect(eye.querySelector("circle")).not.toBeNull();
    fireEvent.click(eye);
    expect(marksHidden()).toBe(true);
    expect(eye.getAttribute("aria-pressed")).toBe("true");
    expect(eye.getAttribute("data-tip")).toBe("Show all marks");
    expect(eye.querySelector("line")).not.toBeNull();
  });

  it("flag off: no eye", async () => {
    flags.delete("suite-match");
    render(<ViewToolButtons calm />);
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Hide all marks" })).toBeNull();
  });
});
