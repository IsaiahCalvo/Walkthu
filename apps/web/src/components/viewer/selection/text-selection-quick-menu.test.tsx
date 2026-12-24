// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TextSelectionQuickMenu } from "./text-selection-quick-menu";

const colors = { highlight: "#ffff00", underline: "#ff0000", squiggly: "#ff0000", strikeout: "#ff0000" };
const onMark = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<div data-testid="viewer-viewport"><div data-walkthru-page-key="p:0">
    <div data-page-key="p:0"></div>
    <div data-pdf-text-selection-layer="walk"><span id="words">SHEET ONE</span></div></div></div>`;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 1000, 1000));
  Range.prototype.getClientRects = () => [new DOMRect(100, 300, 200, 20)] as unknown as DOMRectList;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  onMark.mockReset();
  document.body.innerHTML = "";
});

function pick() {
  act(() => {
    window.getSelection()!.selectAllChildren(document.getElementById("words")!);
    document.dispatchEvent(new Event("selectionchange"));
    vi.advanceTimersByTime(150);
  });
}
const menu = () => screen.queryByRole("toolbar", { name: "Text selection actions" });
const mount = (active: Parameters<typeof TextSelectionQuickMenu>[0]["activeKinds"] = () => []) =>
  render(<TextSelectionQuickMenu owner="walk" colors={colors} activeKinds={active} onMark={onMark} />);

it("offers the marks over picked words, and lets the words go after one", () => {
  mount();
  expect(menu()).toBeNull();
  pick();
  expect(menu()!.dataset.visible).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Add highlight on selected text" }));
  expect(onMark).toHaveBeenCalledWith("highlight", [
    { pageKey: "p:0", text: "SHEET ONE", rects: [{ left: 0.1, top: 0.3, right: 0.3, bottom: 0.32 }] },
  ]);
  expect(window.getSelection()!.isCollapsed).toBe(true);
});

it("says Remove for a mark the words already have", () => {
  mount(() => ["underline"]);
  pick();
  expect(screen.getByRole("button", { name: "Remove underline on selected text" }).getAttribute("aria-pressed")).toBe("true");
});

it("closes on the first Escape and keeps the words picked", () => {
  mount();
  pick();
  const later = vi.fn();
  window.addEventListener("keydown", later);
  act(() => void fireEvent.keyDown(document.body, { key: "Escape" }));
  window.removeEventListener("keydown", later);
  expect(later).not.toHaveBeenCalled();
  expect(menu()).toBeNull();
  expect(window.getSelection()!.toString()).toBe("SHEET ONE");
});

it("stays away from another walk's words", () => {
  document.querySelector<HTMLElement>("[data-pdf-text-selection-layer]")!.dataset.pdfTextSelectionLayer = "other";
  mount();
  pick();
  expect(menu()).toBeNull();
});
