// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeLightPopovers, registerBarePageProbe, registerModalLayer, watchLightPopover } from "./dismiss-rules";

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
  document.body.innerHTML = "";
});

function page(mode: string) {
  const surface = document.createElement("div");
  surface.setAttribute("data-mobile-pdf-surface", "");
  surface.setAttribute("data-interaction-mode", mode);
  const paper = document.createElement("div");
  surface.appendChild(paper);
  const button = document.createElement("button");
  document.body.append(surface, button);
  return { surface, paper, button };
}

function popover() {
  const card = document.createElement("div");
  document.body.appendChild(card);
  const close = vi.fn();
  cleanups.push(watchLightPopover({ contains: (target) => card.contains(target), close }));
  return { card, close };
}

function press(target: Element) {
  const event = new window.PointerEvent("pointerdown", {
    bubbles: true,
    cancelable: true,
    button: 0,
    isPrimary: true,
    pointerType: "mouse",
  });
  target.dispatchEvent(event);
  return event;
}

describe("the shared dismiss rules (M5, Survey DISMISS-RULES)", () => {
  it("R2: a press on the bare page only closes the open menu and never reaches the page", () => {
    const { paper } = page("pen");
    const drew = vi.fn();
    paper.addEventListener("pointerdown", drew);
    const menu = popover();
    press(paper);
    expect(menu.close).toHaveBeenCalled();
    expect(drew).not.toHaveBeenCalled();
  });

  it("R2: the Pan tool is exempt, so its press still pans", () => {
    const { paper } = page("Pan");
    const panned = vi.fn();
    paper.addEventListener("pointerdown", panned);
    const menu = popover();
    press(paper);
    expect(menu.close).toHaveBeenCalled();
    expect(panned).toHaveBeenCalled();
  });

  it("R1: a press on another button closes the menu and still presses the button", () => {
    const { button } = page("pen");
    const pressed = vi.fn();
    button.addEventListener("pointerdown", pressed);
    const menu = popover();
    press(button);
    expect(menu.close).toHaveBeenCalled();
    expect(pressed).toHaveBeenCalled();
  });

  it("R2: a press on a mark found by the page's hit test closes the menu AND picks the mark", () => {
    const { paper } = page("select");
    const picked = vi.fn();
    paper.addEventListener("pointerdown", picked);
    cleanups.push(registerBarePageProbe((_event, target) => paper.contains(target)));
    const menu = popover();
    press(paper);
    expect(menu.close).toHaveBeenCalledWith(expect.anything(), "outside");
    expect(picked).toHaveBeenCalled();
  });

  it("R2: imported annotations, selection handles and polyline vertices are not bare page", () => {
    for (const attribute of ["data-pdf-imported-annotation-id", "data-selection-handle", "data-poly-vertex"]) {
      const { paper } = page("select");
      const mark = document.createElement("div");
      mark.setAttribute(attribute, "1");
      paper.appendChild(mark);
      const reached = vi.fn();
      mark.addEventListener("pointerdown", reached);
      const menu = popover();
      press(mark);
      expect(menu.close).toHaveBeenCalledWith(expect.anything(), "outside");
      expect(reached).toHaveBeenCalled();
      while (cleanups.length) cleanups.pop()!();
      document.body.innerHTML = "";
    }
  });

  it("R5: Escape closes only the topmost popover", () => {
    const lower = popover();
    const upper = popover();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(upper.close).toHaveBeenCalledTimes(1);
    expect(lower.close).not.toHaveBeenCalled();
  });

  it("Back that leaves the page closes every light popover, and no dialog (KAL-1048)", () => {
    const lower = popover();
    const upper = popover();
    const dialog = vi.fn();
    cleanups.push(registerModalLayer({ contains: () => false, close: dialog }));
    closeLightPopovers(new PopStateEvent("popstate"));
    expect(lower.close).toHaveBeenCalledTimes(1);
    expect(upper.close).toHaveBeenCalledTimes(1);
    expect(dialog).not.toHaveBeenCalled();
  });

  it("marks the viewer's page area with Survey's names", () => {
    const viewer = readFileSync(path.resolve(__dirname, "../components/viewer/walkthrough-viewer.tsx"), "utf8");
    expect(viewer).toContain('data-mobile-pdf-surface=""');
    expect(viewer).toContain('data-interaction-mode={activeTool === "pan" ? "Pan" : activeTool}');
  });
});
