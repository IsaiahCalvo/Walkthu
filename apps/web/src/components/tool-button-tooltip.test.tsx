// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToolButtonTooltip } from "./tool-button-tooltip";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const hover = (element: HTMLElement) => fireEvent.pointerOver(element, { pointerType: "mouse" });
const keyboardFocus = (element: HTMLElement) => {
  // Model the browser's focus-visible state explicitly in jsdom.
  const matches = element.matches.bind(element);
  const focusVisible = vi.spyOn(element, "matches").mockImplementation(selector => selector === ":focus-visible" || matches(selector));
  fireEvent.keyDown(document.body, { key: "Tab" });
  act(() => element.focus());
  focusVisible.mockRestore();
};

describe("shared tool button tooltip", () => {
  it("preserves the native button, ref and selection handlers without a layout wrapper", () => {
    const ref = createRef<HTMLButtonElement>(), activate = vi.fn();
    render(<div role="toolbar"><ToolButtonTooltip label="Text" asChild>
      <button ref={ref} aria-label="Text" onPointerDown={event => event.preventDefault()} onClick={activate} />
    </ToolButtonTooltip></div>);
    const button = screen.getByRole("button");
    expect(screen.getByRole("toolbar").firstElementChild).toBe(button);
    expect(ref.current).toBe(button);
    expect(fireEvent.pointerDown(button)).toBe(false);
    fireEvent.click(button);
    expect(activate).toHaveBeenCalledOnce();
  });

  it("shows the viewer's tooltip on hover and keyboard focus, dismissing on Escape and activation", () => {
    render(<ToolButtonTooltip label="Shapes" asChild><button aria-label="Shapes" /></ToolButtonTooltip>);
    const button = screen.getByRole("button");
    hover(button);
    expect(screen.getByRole("tooltip").className).toContain("bg-[#1e1e1e]");
    expect(screen.getByRole("tooltip").textContent).toBe("Shapes");
    fireEvent.keyDown(button, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    keyboardFocus(button);
    expect(screen.getByRole("tooltip").textContent).toBe("Shapes");
    fireEvent.click(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("restores keyboard labels after a pointer action that preserved editor focus", async () => {
    render(<ToolButtonTooltip label="Checklist" asChild><button aria-label="Checklist" onPointerDown={event => event.preventDefault()} /></ToolButtonTooltip>);
    const button = screen.getByRole("button");
    fireEvent.pointerDown(button);
    fireEvent.pointerUp(button);
    await new Promise(resolve => setTimeout(resolve, 5));
    keyboardFocus(button);
    await waitFor(() => expect(screen.getByRole("tooltip").textContent).toBe("Checklist"));
  });

  it("ignores touch compatibility hover and focus arriving after pointer release", () => {
    vi.useFakeTimers();
    render(<ToolButtonTooltip label="Saved" asChild><button aria-label="Sync status" /></ToolButtonTooltip>);
    const button = screen.getByRole("button");
    const focusVisible = vi.spyOn(button, "matches").mockReturnValue(false);
    fireEvent.pointerOver(button, { pointerType: "touch" });
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.pointerUp(button, { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(1));
    fireEvent.mouseEnter(button);
    act(() => button.focus());
    expect(screen.queryByRole("tooltip")).toBeNull();

    act(() => button.blur());
    fireEvent.keyDown(button, { key: "Tab" });
    focusVisible.mockReturnValue(true);
    keyboardFocus(button);
    expect(screen.getByRole("tooltip").textContent).toBe("Saved");
  });

  it("supports real mouse hover when the primary pointer is coarse", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    render(<ToolButtonTooltip label="Draw" asChild><button aria-label="Draw" /></ToolButtonTooltip>);
    const button = screen.getByRole("button");
    fireEvent.pointerOver(button, { pointerType: "touch" });
    fireEvent.mouseEnter(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
    hover(button);
    expect(screen.getByRole("tooltip").textContent).toBe("Draw");
  });

  it("keeps legacy mouse hover without treating touch compatibility events as hover", () => {
    vi.stubGlobal("PointerEvent", undefined);
    render(<ToolButtonTooltip label="Shapes" asChild><button aria-label="Shapes" /></ToolButtonTooltip>);
    const button = screen.getByRole("button");
    const touchMouseOver = new MouseEvent("mouseover", { bubbles: true });
    Object.defineProperty(touchMouseOver, "sourceCapabilities", { value: { firesTouchEvents: true } });
    fireEvent(button, touchMouseOver);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.mouseEnter(button);
    expect(screen.getByRole("tooltip").textContent).toBe("Shapes");
  });

  it("keeps expanded Notes labels in the native modal's top layer", () => {
    render(<dialog open data-notes-expanded><ToolButtonTooltip label="Draw" asChild><button aria-label="Draw" /></ToolButtonTooltip></dialog>);
    keyboardFocus(screen.getByRole("button"));
    expect(screen.getByRole("tooltip").closest("dialog")).toBe(screen.getByRole("dialog"));
  });

  it("suppresses the tooltip while its menu is open", () => {
    const view = render(<ToolButtonTooltip label="More" asChild><button aria-label="More" /></ToolButtonTooltip>);
    keyboardFocus(screen.getByRole("button"));
    view.rerender(<ToolButtonTooltip label="More" asChild disabled><button aria-label="More" aria-expanded /></ToolButtonTooltip>);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("keeps the label open while crossing the gap and hovering its content", () => {
    vi.useFakeTimers();
    render(<ToolButtonTooltip label="Shapes" asChild><button aria-label="Shapes" /></ToolButtonTooltip>);
    const button = screen.getByRole("button");
    hover(button);
    const label = screen.getByRole("tooltip");
    expect(label.className).toContain("pointer-events-auto");
    fireEvent.mouseLeave(button);
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole("tooltip")).toBe(label);
    fireEvent.mouseEnter(label);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip")).toBe(label);
    fireEvent.mouseLeave(label);
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("dismisses the previous label immediately when moving to another button", () => {
    vi.useFakeTimers();
    render(<>
      <ToolButtonTooltip label="Draw" asChild><button aria-label="Draw" /></ToolButtonTooltip>
      <ToolButtonTooltip label="Shapes" asChild><button aria-label="Shapes" /></ToolButtonTooltip>
      <button aria-label="Other action" />
    </>);
    const draw = screen.getByRole("button", { name: "Draw" });
    const shapes = screen.getByRole("button", { name: "Shapes" });
    hover(draw);
    fireEvent.mouseLeave(draw);
    fireEvent.pointerOver(shapes);
    expect(screen.queryByRole("tooltip")).toBeNull();
    hover(shapes);
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(screen.getByRole("tooltip").textContent).toBe("Shapes");
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("tooltip").textContent).toBe("Shapes");
    fireEvent.pointerOver(screen.getByRole("button", { name: "Other action" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("replaces a disabled button's hovered label when keyboard focus moves elsewhere", () => {
    vi.useFakeTimers();
    render(<>
      <ToolButtonTooltip label="Redo"><button aria-label="Redo" disabled /></ToolButtonTooltip>
      <ToolButtonTooltip label="Text" asChild><button aria-label="Text" /></ToolButtonTooltip>
    </>);
    const wrapper = screen.getByRole("button", { name: "Redo" }).parentElement!;
    hover(wrapper);
    expect(screen.getByRole("tooltip").textContent).toBe("Redo");
    fireEvent.mouseLeave(wrapper);
    keyboardFocus(screen.getByRole("button", { name: "Text" }));
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(screen.getByRole("tooltip").textContent).toBe("Text");
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole("tooltip").textContent).toBe("Text");
  });

  it("prevents label clicks from moving native editor focus or selection", () => {
    render(<>
      <div contentEditable suppressContentEditableWarning aria-label="Notes text">Selected words</div>
      <ToolButtonTooltip label="Bold" asChild><button aria-label="Bold" /></ToolButtonTooltip>
    </>);
    const editor = screen.getByLabelText("Notes text");
    act(() => editor.focus());
    const range = document.createRange();
    range.setStart(editor.firstChild!, 0);
    range.setEnd(editor.firstChild!, 8);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    hover(screen.getByRole("button"));
    const label = screen.getByRole("tooltip");
    expect(label.tabIndex).toBe(-1);
    expect(fireEvent.mouseDown(label)).toBe(false);
    expect(fireEvent.pointerDown(label)).toBe(false);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(document.activeElement).toBe(editor);
    expect(selection.toString()).toBe("Selected");
  });
});
