// @vitest-environment jsdom

import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfImportedAnnotationOverlay } from "./pdf-imported-annotation-overlay";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { ViewerModeProvider } from "./viewer-mode";

function annotation(overrides: Partial<PdfImportedAnnotation> = {}): PdfImportedAnnotation {
  const base = {
    id: "annotation-1",
    subtype: "FreeText",
    label: "Panel note",
    contents: "Panel note",
    left: 10,
    top: 12,
    width: 30,
    height: 20,
    rotation: 0,
    originalRect: [10, 12, 40, 32],
    metadata: {},
    ...overrides,
  };
  return {
    sourceBox: {
      left: base.left,
      top: base.top,
      width: base.width,
      height: base.height,
    },
    ...base,
  };
}

describe("PdfImportedAnnotationOverlay", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders nothing without dimensions or annotations", () => {
    const { container, rerender } = render(
      <PdfImportedAnnotationOverlay
        width={0}
        height={100}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation()]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <PdfImportedAnnotationOverlay
        width={100}
        height={100}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("scales annotation boxes and marks text-editable subtypes", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={2}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation()]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    const wrapper = button.parentElement as HTMLElement;
    expect(wrapper.style.left).toBe("20px");
    expect(wrapper.style.top).toBe("24px");
    expect(wrapper.style.width).toBe("60px");
    expect(wrapper.style.height).toBe("40px");
    expect(button.getAttribute("data-pdf-imported-annotation-editable-text")).toBe(
      "true",
    );
    expect(
      document
        .querySelector("[data-pdf-imported-annotation-layer]")
        ?.getAttribute("style"),
    ).toContain("pointer-events: none");
    expect(button.getAttribute("style")).toContain("pointer-events: auto");
  });

  it("exposes normalized ink geometry for marquee hit testing", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "ink-1",
            subtype: "Ink",
            width: 100,
            height: 50,
            metadata: { borderWidth: 6 },
            inkPaths: [
              [
                { x: 10, y: 5 },
                { x: 90, y: 25 },
              ],
            ],
          }),
        ]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );

    const hitRegion = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(hitRegion.tagName.toLowerCase()).toBe("svg");
    expect(hitRegion.getAttribute("data-pdf-imported-annotation-points")).toBe(
      "0.1,0.1 0.9,0.5",
    );
    expect(hitRegion.getAttribute("data-pdf-imported-annotation-stroke-width")).toBe(
      "6",
    );
    expect(
      document.querySelector("[data-pdf-imported-annotation-hit-target]"),
    ).toBeTruthy();
  });

  it("normalizes marquee geometry against the source box after a resize edit", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={400}
        height={400}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "ink-1",
            subtype: "Ink",
            // Resized live box — paths remain in source-box coordinates.
            width: 200,
            height: 100,
            sourceBox: { left: 10, top: 12, width: 100, height: 50 },
            inkPaths: [
              [
                { x: 10, y: 5 },
                { x: 90, y: 25 },
              ],
            ],
          }),
        ]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );

    const hitRegion = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(hitRegion.getAttribute("data-pdf-imported-annotation-points")).toBe(
      "0.1,0.1 0.9,0.5",
    );
    expect(hitRegion.getAttribute("viewBox")).toBe("0 0 100 50");
  });

  it("does not paint a duplicate visible copy of pristine unselected ink", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "ink-1",
            subtype: "Ink",
            width: 100,
            height: 50,
            metadata: { borderWidth: 4, color: "#ef4444" },
            inkPaths: [
              [
                { x: 10, y: 5 },
                { x: 90, y: 25 },
              ],
            ],
          }),
        ]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );

    expect(
      document.querySelector("[data-pdf-imported-annotation-live]"),
    ).toBeNull();
    expect(
      document.querySelector("[data-pdf-imported-annotation-mask]"),
    ).toBeNull();
    const hitTarget = document.querySelector(
      "[data-pdf-imported-annotation-hit-target]",
    );
    expect(hitTarget?.getAttribute("stroke")).toBe("transparent");
    expect(hitTarget?.getAttribute("pointer-events")).toBe("stroke");
    expect(
      document.querySelector("button[data-pdf-imported-annotation-id='ink-1']"),
    ).toBeNull();
  });

  it("masks the baked raster and repaints live SVG once an annotation has an edit", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={400}
        height={400}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "ink-1",
            subtype: "Ink",
            // Moved from its source position → stored edit in effect.
            left: 150,
            top: 40,
            width: 100,
            height: 50,
            sourceBox: { left: 10, top: 12, width: 100, height: 50 },
            metadata: { borderWidth: 4, color: "rgb(239, 68, 68)" },
            inkPaths: [
              [
                { x: 10, y: 5 },
                { x: 90, y: 25 },
              ],
            ],
          }),
        ]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );

    // Mask covers the ORIGINAL bounds (with anti-alias padding).
    const mask = document.querySelector(
      "[data-pdf-imported-annotation-mask='ink-1']",
    );
    expect(mask).toBeTruthy();
    expect(mask?.getAttribute("fill")).toBe("#ffffff");
    expect(Number(mask?.getAttribute("x"))).toBeLessThanOrEqual(10);
    expect(Number(mask?.getAttribute("y"))).toBeLessThanOrEqual(12);
    expect(Number(mask?.getAttribute("width"))).toBeGreaterThanOrEqual(100);

    // Live repaint renders the geometry at the CURRENT position.
    const live = document.querySelector(
      "[data-pdf-imported-annotation-live='ink-1']",
    );
    expect(live).toBeTruthy();
    const nestedSvg = live?.querySelector("svg");
    expect(nestedSvg?.getAttribute("x")).toBe("150");
    expect(nestedSvg?.getAttribute("y")).toBe("40");
    const polyline = live?.querySelector("polyline");
    expect(polyline?.getAttribute("stroke")).toBe("rgb(239, 68, 68)");
  });

  it("paints masks and repaints below the stroke layer, not in the interaction layer", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={400}
        height={400}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "ink-1",
            subtype: "Ink",
            left: 150,
            top: 40,
            width: 100,
            height: 50,
            sourceBox: { left: 10, top: 12, width: 100, height: 50 },
            inkPaths: [
              [
                { x: 10, y: 5 },
                { x: 90, y: 25 },
              ],
            ],
          }),
        ]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );

    // Paint layer sits between the detail tiles (z-3) and the stroke layer
    // (z-5) so the opaque mask never occludes user strokes/highlights/pins.
    const paintLayer = document.querySelector(
      "[data-pdf-imported-annotation-paint-layer]",
    ) as HTMLElement;
    expect(paintLayer).toBeTruthy();
    expect(paintLayer.style.zIndex).toBe("4");
    expect(
      paintLayer.querySelector("[data-pdf-imported-annotation-mask='ink-1']"),
    ).toBeTruthy();
    expect(
      paintLayer.querySelector("[data-pdf-imported-annotation-live='ink-1']"),
    ).toBeTruthy();

    const interactionLayer = document.querySelector(
      "[data-pdf-imported-annotation-layer]",
    ) as HTMLElement;
    expect(interactionLayer.style.zIndex).toBe("60");
    expect(
      interactionLayer.querySelector("[data-pdf-imported-annotation-mask]"),
    ).toBeNull();
    expect(
      interactionLayer.querySelector("[data-pdf-imported-annotation-live]"),
    ).toBeNull();
  });

  it("masks a hidden annotation without repainting or hit targets", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ id: "gone-1", hidden: true })]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
      />,
    );

    expect(
      document.querySelector("[data-pdf-imported-annotation-mask='gone-1']"),
    ).toBeTruthy();
    expect(
      document.querySelector("[data-pdf-imported-annotation-live='gone-1']"),
    ).toBeNull();
    expect(
      document.querySelector("[data-pdf-imported-annotation-id='gone-1']"),
    ).toBeNull();
  });

  it("selects annotations and emits the selection event", () => {
    const onSelect = vi.fn();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const events: CustomEvent[] = [];
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ id: "note-1", subtype: "Stamp" })]}
        selectedAnnotationId={null}
        onSelect={onSelect}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Select imported PDF annotation: Panel note",
      }),
    );

    expect(onSelect).toHaveBeenCalledWith("note-1");
    expect(events[0]?.detail).toEqual({
      annotationIds: ["note-1"],
      pageKey: "floor-1:0",
      subtype: "Stamp",
    });

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
    log.mockRestore();
  });

  it("shift-click adds imported PDF path annotations to the current selection", () => {
    const onSelectionChange = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({ id: "note-1", label: "Existing", subtype: "Stamp" }),
          annotation({
            id: "ink-1",
            label: "Ink mark",
            subtype: "Ink",
            width: 100,
            height: 50,
            inkPaths: [
              [
                { x: 10, y: 5 },
                { x: 90, y: 25 },
              ],
            ],
          }),
        ]}
        selectedAnnotationIds={new Set(["note-1"])}
        onSelectionChange={onSelectionChange}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Select imported PDF annotation: Ink mark",
      }),
      { shiftKey: true },
    );

    expect(onSelectionChange).toHaveBeenCalledWith(["note-1", "ink-1"]);
  });

  it("alt-click subtracts imported PDF path annotations from the current selection", () => {
    const onSelectionChange = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({ id: "note-1", label: "Existing", subtype: "Stamp" }),
          annotation({
            id: "ink-1",
            label: "Ink mark",
            subtype: "Ink",
            width: 100,
            height: 50,
            inkPaths: [
              [
                { x: 10, y: 5 },
                { x: 90, y: 25 },
              ],
            ],
          }),
        ]}
        selectedAnnotationIds={new Set(["note-1", "ink-1"])}
        onSelectionChange={onSelectionChange}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Select imported PDF annotation: Ink mark",
      }),
      { altKey: true },
    );

    expect(onSelectionChange).toHaveBeenCalledWith(["note-1"]);
  });

  it("keeps a shift-click addition through the trailing browser click", () => {
    // Live-state repro: selection updates between pointerdown and the click
    // the browser fires afterwards. Without suppression the click recomputes
    // the mode from the fresh `selected` prop and inverts the pointerdown.
    function SelectionHarness() {
      const [ids, setIds] = useState<ReadonlySet<string>>(
        new Set(["note-1"]),
      );
      return (
        <PdfImportedAnnotationOverlay
          width={200}
          height={200}
          userScale={1}
          pageKey="floor-1:0"
          activeTool="select"
          annotations={[
            annotation({ id: "note-1", label: "Existing", subtype: "Stamp" }),
            annotation({
              id: "ink-1",
              label: "Ink mark",
              subtype: "Ink",
              width: 100,
              height: 50,
              inkPaths: [
                [
                  { x: 10, y: 5 },
                  { x: 90, y: 25 },
                ],
              ],
            }),
          ]}
          selectedAnnotationIds={ids}
          onSelectionChange={(next) => setIds(new Set(next))}
        />
      );
    }
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    render(<SelectionHarness />);

    const ink = screen.getByRole("button", {
      name: "Select imported PDF annotation: Ink mark",
    });
    fireEvent.pointerDown(ink, { shiftKey: true, button: 0 });
    fireEvent.click(ink, { shiftKey: true });

    expect(
      ink.getAttribute("data-pdf-imported-annotation-selected"),
    ).toBe("true");
    const existing = screen.getByRole("button", {
      name: "Select imported PDF annotation: Existing",
    });
    expect(
      existing.getAttribute("data-pdf-imported-annotation-selected"),
    ).toBe("true");

    // Alt-click sequence removes the member again and stays removed.
    fireEvent.pointerDown(ink, { altKey: true, button: 0 });
    fireEvent.click(ink, { altKey: true });
    expect(
      ink.getAttribute("data-pdf-imported-annotation-selected"),
    ).toBe("false");
    expect(
      existing.getAttribute("data-pdf-imported-annotation-selected"),
    ).toBe("true");
    log.mockRestore();
  });

  it("renders the shared selection frame with handles and clears selection on Escape", () => {
    const onSelect = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        width={400}
        height={400}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ id: "note-1", width: 120, height: 80 })]}
        selectedAnnotationId="note-1"
        onSelect={onSelect}
        onCommitEdits={vi.fn()}
      />,
    );

    expect(document.querySelector("[data-stroke-selection-overlay]")).toBeTruthy();
    expect(document.querySelectorAll("[data-resize-handle]")).toHaveLength(8);
    expect(document.querySelector("[data-rotation-handle='mtr']")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("blocks transforms for appearance-stream annotations it cannot repaint", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    render(
      <PdfImportedAnnotationOverlay
        width={400}
        height={400}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "stamp-1",
            label: "Signature",
            subtype: "Stamp",
            width: 120,
            height: 80,
          }),
        ]}
        selectedAnnotationId="stamp-1"
        onSelect={vi.fn()}
        onCommitEdits={vi.fn()}
      />,
    );

    // Selection frame renders, but no move/resize/rotate affordances — a
    // stamp's raster cannot be replaced by a faithful live repaint.
    expect(document.querySelector("[data-stroke-selection-overlay]")).toBeTruthy();
    expect(document.querySelectorAll("[data-resize-handle]")).toHaveLength(0);
    expect(document.querySelector("[data-rotation-handle='mtr']")).toBeNull();

    // A pointer-down drag must not start a transform session (which would
    // white-mask the stamp's baked pixels).
    fireEvent.pointerDown(
      screen.getByRole("button", {
        name: "Select imported PDF annotation: Signature",
      }),
      { button: 0 },
    );
    expect(
      document.querySelector("[data-pdf-imported-annotation-mask='stamp-1']"),
    ).toBeNull();
    log.mockRestore();
  });

  it("hides transform handles in readonly share mode", () => {
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <PdfImportedAnnotationOverlay
          width={400}
          height={400}
          userScale={1}
          pageKey="floor-1:0"
          activeTool="select"
          annotations={[annotation({ id: "note-1", width: 120, height: 80 })]}
          selectedAnnotationId="note-1"
          onSelect={vi.fn()}
          onCommitEdits={vi.fn()}
        />
      </ViewerModeProvider>,
    );

    expect(document.querySelector("[data-stroke-selection-overlay]")).toBeTruthy();
    expect(document.querySelectorAll("[data-resize-handle]")).toHaveLength(0);
    expect(document.querySelector("[data-rotation-handle='mtr']")).toBeNull();
  });

  it("renders one union frame for a marquee multi-selection and clears cross-page", () => {
    const onSelectionChange = vi.fn();
    const selectedAnnotationIds = new Set(["ink-1", "polyline-1"]);
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({ id: "ink-1", label: "Ink", subtype: "Ink" }),
          annotation({ id: "polyline-1", label: "Line", subtype: "PolyLine" }),
          annotation({ id: "other-page", label: "Other", subtype: "Ink" }),
        ]}
        selectedAnnotationIds={selectedAnnotationIds}
        onSelectionChange={onSelectionChange}
        onCommitEdits={vi.fn()}
      />,
    );

    expect(
      document.querySelectorAll("[data-stroke-selection-overlay]"),
    ).toHaveLength(1);

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          annotationIds: ["other-page"],
          pageKey: "floor-1:1",
        },
      }),
    );

    expect(onSelectionChange).toHaveBeenCalledWith([]);
  });

  it("merges imported PDF marquee selection events when Shift adds hits", () => {
    const onSelectionChange = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({ id: "ink-1", label: "Ink", subtype: "Ink" }),
          annotation({ id: "polyline-1", label: "Line", subtype: "PolyLine" }),
        ]}
        selectedAnnotationIds={new Set(["ink-1"])}
        onSelectionChange={onSelectionChange}
      />,
    );

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          annotationIds: ["polyline-1"],
          pageKey: "floor-1:0",
          selectionMode: "add",
        },
      }),
    );

    expect(onSelectionChange).toHaveBeenCalledWith(["ink-1", "polyline-1"]);
  });

  it("subtracts imported PDF marquee selection events when Option or Alt is held", () => {
    const onSelectionChange = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({ id: "ink-1", label: "Ink", subtype: "Ink" }),
          annotation({ id: "polyline-1", label: "Line", subtype: "PolyLine" }),
        ]}
        selectedAnnotationIds={new Set(["ink-1", "polyline-1"])}
        onSelectionChange={onSelectionChange}
      />,
    );

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          annotationIds: ["ink-1"],
          pageKey: "floor-1:0",
          selectionMode: "subtract",
        },
      }),
    );

    expect(onSelectionChange).toHaveBeenCalledWith(["polyline-1"]);
  });

  it("Delete commits hidden tombstone edits and clears the selection", () => {
    const onCommitEdits = vi.fn();
    const onSelectionChange = vi.fn();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({ id: "note-1" }),
          annotation({ id: "note-2", left: 60 }),
        ]}
        selectedAnnotationIds={new Set(["note-1", "note-2"])}
        onSelectionChange={onSelectionChange}
        onCommitEdits={onCommitEdits}
      />,
    );

    fireEvent.keyDown(window, { key: "Delete" });

    expect(onCommitEdits).toHaveBeenCalledTimes(1);
    const updates = onCommitEdits.mock.calls[0]![0] as Array<{
      edit: { sourceId: string; hidden: boolean };
      previous: { hidden: boolean };
    }>;
    expect(updates).toHaveLength(2);
    expect(updates.map((u) => u.edit.sourceId).sort()).toEqual([
      "note-1",
      "note-2",
    ]);
    expect(updates.every((u) => u.edit.hidden)).toBe(true);
    expect(updates.every((u) => !u.previous.hidden)).toBe(true);
    // Selection cleared through the shared event channel.
    expect(onSelectionChange).toHaveBeenCalledWith([]);
    log.mockRestore();
  });

  it("Delete does nothing in readonly mode or while typing in an input", () => {
    const onCommitEdits = vi.fn();
    const { unmount } = render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <PdfImportedAnnotationOverlay
          width={200}
          height={200}
          userScale={1}
          pageKey="floor-1:0"
          activeTool="select"
          annotations={[annotation({ id: "note-1" })]}
          selectedAnnotationIds={new Set(["note-1"])}
          onSelectionChange={vi.fn()}
          onCommitEdits={onCommitEdits}
        />
      </ViewerModeProvider>,
    );
    fireEvent.keyDown(window, { key: "Delete" });
    expect(onCommitEdits).not.toHaveBeenCalled();
    unmount();

    render(
      <div>
        <input data-testid="rename" />
        <PdfImportedAnnotationOverlay
          width={200}
          height={200}
          userScale={1}
          pageKey="floor-1:0"
          activeTool="select"
          annotations={[annotation({ id: "note-1" })]}
          selectedAnnotationIds={new Set(["note-1"])}
          onSelectionChange={vi.fn()}
          onCommitEdits={onCommitEdits}
        />
      </div>,
    );
    fireEvent.keyDown(screen.getByTestId("rename"), { key: "Backspace" });
    expect(onCommitEdits).not.toHaveBeenCalled();
  });
});
