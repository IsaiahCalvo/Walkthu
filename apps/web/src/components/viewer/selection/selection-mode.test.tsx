// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSelectMode, saveSelectMode, SELECT_MODE_STORAGE_KEY } from "@/vendor/survey-selection/selectModes";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import type { ToolId } from "../viewer-toolbar";
import { SelectionModeProvider, useSelectionMode } from "./selection-mode";
import { findHitAnnotationIdAtPoint } from "./stroke-transform-interaction";
import type { CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";

function PickedMode({ label }: { label: string }) {
  const { mode, textSelect, choose } = useSelectionMode();
  return <section aria-label={label}>
    <span data-testid={`${label}-mode`}>{mode}</span>
    <span data-testid={`${label}-text-select`}>{String(textSelect)}</span>
    <button onClick={() => choose("text")}>Pick text</button>
    <button onClick={() => choose("rectangle")}>Pick rectangle</button>
    <input aria-label="Notes" />
  </section>;
}

afterEach(() => { cleanup(); localStorage.clear(); });

describe("SelectionModeProvider (#497)", () => {
  it("switches only the active drawing, preserves native typing, persists lasso, and never persists text across drawings", () => {
    const arm = vi.fn(), backgroundArm = vi.fn();
    render(<>
      <SelectionModeProvider isActive activeTool="select" onSelectTool={arm}><PickedMode label="first" /></SelectionModeProvider>
      <SelectionModeProvider isActive={false} activeTool="pan" onSelectTool={backgroundArm}><PickedMode label="second" /></SelectionModeProvider>
    </>);
    const first = within(screen.getByRole("region", { name: "first" }));
    const second = within(screen.getByRole("region", { name: "second" }));
    fireEvent.keyDown(window, { key: "√", code: "KeyV", altKey: true });
    expect(first.getByTestId("first-mode").textContent).toBe("lasso");
    expect(second.getByTestId("second-mode").textContent).toBe("rectangle");
    expect(localStorage.getItem(SELECT_MODE_STORAGE_KEY)).toBe("lasso");

    // Typing inside an input never changes mode.
    fireEvent.keyDown(first.getByRole("textbox"), { key: "V", shiftKey: true });
    expect(arm).toHaveBeenCalledTimes(1);

    // Shift+V enters Text Select for the active drawing only, without persisting "text".
    fireEvent.keyDown(window, { key: "V", shiftKey: true });
    expect(first.getByTestId("first-mode").textContent).toBe("text");
    expect(first.getByTestId("first-text-select").textContent).toBe("true");
    expect(backgroundArm).not.toHaveBeenCalled();
    expect(localStorage.getItem(SELECT_MODE_STORAGE_KEY)).toBe("lasso");

    // Newly opened drawings inherit persisted lasso, never transient text.
    render(<SelectionModeProvider isActive={false} activeTool="select" onSelectTool={backgroundArm}><PickedMode label="third" /></SelectionModeProvider>);
    expect(within(screen.getByRole("region", { name: "third" })).getByTestId("third-mode").textContent).toBe("lasso");

    fireEvent.keyDown(window, { key: "v" });
    expect(first.getByTestId("first-mode").textContent).toBe("rectangle");
    expect(localStorage.getItem(SELECT_MODE_STORAGE_KEY)).toBe("rectangle");
  });

  it("ignores stale lastSelectMode='text' in storage so fresh loads never trap shape selection", () => {
    localStorage.setItem(SELECT_MODE_STORAGE_KEY, "text");
    expect(loadSelectMode()).toBe("rectangle");
    saveSelectMode("text");
    expect(loadSelectMode()).toBe("rectangle");

    render(
      <SelectionModeProvider isActive activeTool="select" onSelectTool={vi.fn()}>
        <PickedMode label="fresh" />
      </SelectionModeProvider>,
    );
    expect(screen.getByTestId("fresh-mode").textContent).toBe("rectangle");
    expect(screen.getByTestId("fresh-text-select").textContent).toBe("false");
  });

  it("exits Text Select on Escape when no text is selected, and clears text range first when text is selected", () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
        <SelectionModeProvider isActive activeTool="select" onSelectTool={vi.fn()}>
          <PickedMode label="doc" />
          <div data-pdf-text-selection-layer="walk-1">
            <span data-testid="pdf-word">Pump Room 101</span>
          </div>
        </SelectionModeProvider>
      </ViewerActiveStateProvider>,
    );
    fireEvent.keyDown(window, { key: "V", shiftKey: true });
    expect(screen.getByTestId("doc-mode").textContent).toBe("text");

    // Simulate a live browser text selection inside the PDF text layer.
    const word = screen.getByTestId("pdf-word").firstChild!;
    const range = document.createRange();
    range.setStart(word, 0);
    range.setEnd(word, 4);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    expect(sel.isCollapsed).toBe(false);

    // First Escape clears the text selection while keeping Text Select active.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(window.getSelection()!.rangeCount).toBe(0);
    expect(screen.getByTestId("doc-mode").textContent).toBe("text");

    // Second Escape (no text selected) exits Text Select back to rectangle mode.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("doc-mode").textContent).toBe("rectangle");
    expect(screen.getByTestId("doc-text-select").textContent).toBe("false");
  });

  it("resets transient Text Select when switching to a drawing/shape tool while preserving it across temporary Pan", () => {
    function ToolSwitcher() {
      const [tool, setTool] = useState<ToolId>("select");
      return (
        <SelectionModeProvider isActive activeTool={tool} onSelectTool={() => setTool("select")}>
          <PickedMode label="switch" />
          <button onClick={() => setTool("pan")}>Pan</button>
          <button onClick={() => setTool("shape-rect")}>Rect</button>
          <button onClick={() => setTool("select")}>Select</button>
        </SelectionModeProvider>
      );
    }
    render(<ToolSwitcher />);
    fireEvent.click(screen.getByRole("button", { name: "Pick text" }));
    expect(screen.getByTestId("switch-mode").textContent).toBe("text");

    // Temporary Pan preserves Text Select when returning to Select.
    fireEvent.click(screen.getByRole("button", { name: "Pan" }));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByTestId("switch-mode").textContent).toBe("text");

    // Switching to a shape tool clears transient Text Select so returning to Select selects shapes.
    fireEvent.click(screen.getByRole("button", { name: "Rect" }));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByTestId("switch-mode").textContent).toBe("rectangle");
    expect(screen.getByTestId("switch-text-select").textContent).toBe("false");
  });

  it("hit-tests hollow rectangle edges and filled shapes accurately for Text Select click-through", () => {
    const hollowRect: CanonicalAnnotationStroke = {
      color: "#e6563d",
      opacity: 1,
      widthPx: 2,
      points: [
        { xPct: 0.2, yPct: 0.2 },
        { xPct: 0.6, yPct: 0.2 },
        { xPct: 0.6, yPct: 0.5 },
        { xPct: 0.2, yPct: 0.5 },
        { xPct: 0.2, yPct: 0.2 },
      ],
      shape: { kind: "rect" },
    };
    const filledRect: CanonicalAnnotationStroke = {
      ...hollowRect,
      shape: { kind: "rect", fillColor: "#4a90e2", fillOpacity: 0.3 },
    };
    // Edge of hollow rectangle hits.
    expect(
      findHitAnnotationIdAtPoint({
        annotations: [{ id: "rect-1", stroke: hollowRect }],
        x: 400,
        y: 200,
        pageWidth: 1000,
        pageHeight: 1000,
        screenToLocal: 1,
      }),
    ).toBe("rect-1");
    // Empty interior of hollow rectangle does not hit (lets PDF text inside remain selectable).
    expect(
      findHitAnnotationIdAtPoint({
        annotations: [{ id: "rect-1", stroke: hollowRect }],
        x: 400,
        y: 350,
        pageWidth: 1000,
        pageHeight: 1000,
        screenToLocal: 1,
      }),
    ).toBeNull();
    // Interior of filled rectangle hits.
    expect(
      findHitAnnotationIdAtPoint({
        annotations: [{ id: "rect-fill", stroke: filledRect }],
        x: 400,
        y: 350,
        pageWidth: 1000,
        pageHeight: 1000,
        screenToLocal: 1,
      }),
    ).toBe("rect-fill");
  });
});
