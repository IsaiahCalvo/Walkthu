// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TextSelectionQuickMenu } from "./text-selection-quick-menu";
import { useLiveTextPick } from "./use-live-text-pick";

const paints = { highlight: { color: "#ffff00" }, underline: { color: "#ff0000" }, squiggly: { color: "#ff0000" }, strikeout: { color: "#ff0000" } };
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
type Props = Parameters<typeof TextSelectionQuickMenu>[0];
function Menu({ activeKinds, quiet }: Pick<Props, "activeKinds" | "quiet">) {
  return <TextSelectionQuickMenu owner="walk" live={useLiveTextPick("walk")} quiet={quiet} paints={paints} activeKinds={activeKinds} onMark={onMark} />;
}
const mount = (active: Props["activeKinds"] = () => [], quiet = false) => render(<Menu activeKinds={active} quiet={quiet} />);

it("stays away while the hyperlink box is open on the same words", () => {
  mount(() => [], true);
  pick();
  expect(menu()).toBeNull();
});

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

it("lets the words go on one click on the page, not on the tool bar or after a drag", () => {
  mount();
  const page = document.querySelector("[data-pdf-text-selection-layer]")!;
  const wrap = document.createElement("div");
  wrap.dataset.surveyPageEngine = "";
  page.before(wrap);
  wrap.append(page);
  const press = (target: Element, by = 0) => {
    act(() => void fireEvent.pointerDown(target, { button: 0, clientX: 10, clientY: 10 }));
    act(() => void fireEvent.pointerUp(target, { button: 0, clientX: 10 + by, clientY: 10 }));
    act(() => void vi.advanceTimersByTime(80));
  };
  pick();
  press(document.body);
  expect(window.getSelection()!.toString()).toBe("SHEET ONE");
  press(wrap, 40);
  expect(window.getSelection()!.toString()).toBe("SHEET ONE");
  press(wrap);
  expect(window.getSelection()!.toString()).toBe("");
});

it("stays away from another walk's words", () => {
  document.querySelector<HTMLElement>("[data-pdf-text-selection-layer]")!.dataset.pdfTextSelectionLayer = "other";
  mount();
  pick();
  expect(menu()).toBeNull();
});

it("keeps the words and their menu when two fingers zoom", () => {
  mount();
  pick();
  const finger = (type: string, pointerId: number) =>
    act(() => void fireEvent(document.body, Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: 10, clientY: 10 }), {
      pointerType: "touch", pointerId, isPrimary: pointerId === 1,
    })));
  finger("pointerdown", 1);
  finger("pointerdown", 2);
  expect(menu()).toBeNull();
  finger("pointerup", 1);
  finger("pointerup", 2);
  act(() => void vi.advanceTimersByTime(80));
  expect(menu()!.dataset.visible).toBe("true");
  expect(window.getSelection()!.toString()).toBe("SHEET ONE");
});
