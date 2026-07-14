// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render as rtlRender,
  screen,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfImportedAnnotationOverlay } from "./pdf-imported-annotation-overlay";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";

function render(
  ui: ReactElement,
  {
    walkthroughId = "walkthrough-1",
    isActive = true,
    mode = "edit",
  }: {
    walkthroughId?: string | null;
    isActive?: boolean;
    mode?: "edit" | "readonly";
  } = {},
) {
  const wrap = (nextUi: ReactElement) => (
    <ViewerModeProvider value={{ mode }}>
      <ViewerActiveStateProvider value={{ walkthroughId, isActive }}>
        {nextUi}
      </ViewerActiveStateProvider>
    </ViewerModeProvider>
  );
  const result = rtlRender(wrap(ui));
  return {
    ...result,
    rerender: (nextUi: ReactElement) => result.rerender(wrap(nextUi)),
  };
}

function annotation(
  overrides: Partial<PdfImportedAnnotation> = {},
): PdfImportedAnnotation {
  return {
    id: "annotation-1",
    subtype: "FreeText",
    label: "Panel note",
    contents: "Panel note",
    left: 10,
    top: 12,
    width: 30,
    height: 20,
    rotation: 0,
    sourceBox: { left: 10, top: 12, width: 30, height: 20 },
    editRevision: 0,
    originalRect: [10, 12, 40, 32],
    metadata: {},
    ...overrides,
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
        onAnnotationsChange={vi.fn()}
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
        onAnnotationsChange={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("scales annotation boxes and marks text-editable subtypes", () => {
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={2}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation()]}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
        onAnnotationsChange={vi.fn()}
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
    expect(
      button.getAttribute("data-pdf-imported-annotation-editable-text"),
    ).toBe("true");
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
        walkthroughId="walkthrough-1"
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
            sourceBox: { left: 10, top: 12, width: 100, height: 50 },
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
        onAnnotationsChange={vi.fn()}
      />,
    );

    const hitRegion = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(hitRegion.tagName.toLowerCase()).toBe("svg");
    expect(hitRegion.getAttribute("data-pdf-imported-annotation-points")).toBe(
      "0.1,0.1 0.9,0.5",
    );
    expect(
      hitRegion.getAttribute("data-pdf-imported-annotation-stroke-width"),
    ).toBe("6");
    expect(
      document.querySelector("[data-pdf-imported-annotation-hit-target]"),
    ).toBeTruthy();
  });

  it("does not paint a duplicate visible copy of imported PDF ink", () => {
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
        onAnnotationsChange={vi.fn()}
      />,
    );

    expect(
      document.querySelector("[data-pdf-imported-annotation-visual]"),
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
        onAnnotationsChange={vi.fn()}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Select imported PDF annotation: Panel note",
      }),
    );

    expect(onSelect).toHaveBeenCalledWith("note-1");
    expect(events[0]?.detail).toEqual({
      walkthroughId: "walkthrough-1",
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
        onAnnotationsChange={vi.fn()}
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
        onAnnotationsChange={vi.fn()}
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

  it("renders selection handles and clears selection on Escape", () => {
    const onSelect = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ id: "note-1" })]}
        selectedAnnotationId="note-1"
        onSelect={onSelect}
        onAnnotationsChange={vi.fn()}
        onCommitEdit={vi.fn()}
      />,
    );

    expect(
      document.querySelector("[data-pdf-imported-annotation-selection-box]"),
    ).toBeTruthy();
    expect(
      document.querySelectorAll("[data-pdf-imported-annotation-handle]"),
    ).toHaveLength(8);
    expect(
      document
        .querySelector("[data-pdf-imported-annotation-selection-box]")
        ?.getAttribute("style"),
    ).toContain("pointer-events: none");
    expect(
      document
        .querySelector("[data-pdf-imported-annotation-handle]")
        ?.getAttribute("style"),
    ).toContain("pointer-events: auto");

    fireEvent.keyDown(window, { key: "Escape" });

    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("reflects marquee-driven multi-selection events for imported PDF annotations", () => {
    const onSelectionChange = vi.fn();
    const selectedAnnotationIds = new Set(["ink-1", "polyline-1"]);
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "ink-1",
            label: "Ink",
            subtype: "Ink",
            geometryPaths: [
              [
                { x: 0, y: 0 },
                { x: 30, y: 20 },
              ],
            ],
          }),
          annotation({
            id: "polyline-1",
            label: "Line",
            subtype: "PolyLine",
            geometryPaths: [
              [
                { x: 0, y: 0 },
                { x: 30, y: 20 },
              ],
            ],
          }),
          annotation({ id: "other-page", label: "Other", subtype: "Ink" }),
        ]}
        selectedAnnotationIds={selectedAnnotationIds}
        onSelectionChange={onSelectionChange}
        onAnnotationsChange={vi.fn()}
        onCommitEdit={vi.fn()}
      />,
    );

    expect(
      document.querySelectorAll("[data-pdf-imported-annotation-selection-box]"),
    ).toHaveLength(2);

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          walkthroughId: "walkthrough-1",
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
        onAnnotationsChange={vi.fn()}
      />,
    );

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          walkthroughId: "walkthrough-1",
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
        onAnnotationsChange={vi.fn()}
      />,
    );

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          walkthroughId: "walkthrough-1",
          annotationIds: ["ink-1"],
          pageKey: "floor-1:0",
          selectionMode: "subtract",
        },
      }),
    );

    expect(onSelectionChange).toHaveBeenCalledWith(["polyline-1"]);
  });

  it("only the active matching walkthrough receives imported PDF selection events", () => {
    const onSelectionChangeA = vi.fn();
    const onSelectionChangeB = vi.fn();

    const viewers = (activeViewerId: string) => (
      <>
        <ViewerActiveStateProvider
          value={{
            walkthroughId: "walk-a",
            isActive: activeViewerId === "walk-a",
          }}
        >
          <PdfImportedAnnotationOverlay
            width={200}
            height={200}
            userScale={1}
            pageKey="floor-a:0"
            activeTool="select"
            annotations={[annotation({ id: "annotation-a" })]}
            selectedAnnotationIds={new Set()}
            onSelectionChange={onSelectionChangeA}
            onAnnotationsChange={vi.fn()}
          />
        </ViewerActiveStateProvider>
        <ViewerActiveStateProvider
          value={{
            walkthroughId: "walk-b",
            isActive: activeViewerId === "walk-b",
          }}
        >
          <PdfImportedAnnotationOverlay
            width={200}
            height={200}
            userScale={1}
            pageKey="floor-b:0"
            activeTool="select"
            annotations={[annotation({ id: "annotation-b" })]}
            selectedAnnotationIds={new Set()}
            onSelectionChange={onSelectionChangeB}
            onAnnotationsChange={vi.fn()}
          />
        </ViewerActiveStateProvider>
      </>
    );

    const { rerender } = rtlRender(viewers("walk-a"));

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          walkthroughId: "walk-a",
          annotationIds: ["annotation-a"],
          pageKey: "floor-a:0",
        },
      }),
    );
    expect(onSelectionChangeA).toHaveBeenCalledWith(["annotation-a"]);
    expect(onSelectionChangeB).not.toHaveBeenCalled();

    rerender(viewers("walk-b"));
    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          walkthroughId: "walk-a",
          annotationIds: ["annotation-a"],
          pageKey: "floor-a:0",
        },
      }),
    );
    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          walkthroughId: "walk-b",
          annotationIds: ["annotation-b"],
          pageKey: "floor-b:0",
        },
      }),
    );

    expect(onSelectionChangeA).toHaveBeenCalledTimes(1);
    expect(onSelectionChangeB).toHaveBeenCalledTimes(1);
    expect(onSelectionChangeB).toHaveBeenCalledWith(["annotation-b"]);
  });

  it("cancels ownership-lost drag state before accepting fresh click and Escape input", () => {
    const events: CustomEvent[] = [];
    const onAnnotationsChange = vi.fn();
    const onSelect = vi.fn();
    const listener = (event: Event) => events.push(event as CustomEvent);
    window.addEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );

    const viewer = (isActive: boolean) => (
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive }}>
        <PdfImportedAnnotationOverlay
          walkthroughId="walk-a"
          width={200}
          height={200}
          userScale={1}
          pageKey="floor-a:0"
          activeTool="select"
          annotations={[annotation({ id: "annotation-a" })]}
          selectedAnnotationId="annotation-a"
          onSelect={onSelect}
          onAnnotationsChange={onAnnotationsChange}
          onCommitEdit={vi.fn()}
        />
      </ViewerActiveStateProvider>
    );

    const { rerender } = rtlRender(viewer(true));
    const dragTarget = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    Object.defineProperty(dragTarget, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    const activeLayer = document.querySelector(
      "[data-pdf-imported-annotation-layer]",
    ) as HTMLElement;
    vi.spyOn(activeLayer, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 200,
      bottom: 200,
      width: 200,
      height: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    fireEvent.pointerDown(dragTarget, {
      pointerId: 7,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(dragTarget, {
      pointerId: 7,
      clientX: 30,
      clientY: 30,
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(events).toHaveLength(0);

    rerender(viewer(false));
    const hiddenHitTarget = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(hiddenHitTarget.style.pointerEvents).toBe("none");
    expect(
      document.querySelector("[data-pdf-imported-annotation-selection-box]"),
    ).toBeNull();
    expect(onAnnotationsChange).toHaveBeenCalledTimes(2);

    fireEvent.pointerMove(hiddenHitTarget, {
      pointerId: 7,
      clientX: 40,
      clientY: 40,
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(2);
    fireEvent.click(hiddenHitTarget);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(events).toHaveLength(0);

    rerender(viewer(true));
    const activeHitTarget = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(activeHitTarget.style.pointerEvents).toBe("auto");
    fireEvent.click(
      document.querySelector(
        "[data-pdf-imported-annotation-layer]",
      ) as HTMLElement,
    );
    fireEvent.click(activeHitTarget);
    fireEvent.keyDown(window, { key: "Escape" });

    expect(events.map((event) => event.detail)).toEqual([
      {
        walkthroughId: "walk-a",
        annotationIds: [],
        pageKey: "floor-a:0",
      },
      {
        walkthroughId: "walk-a",
        annotationIds: ["annotation-a"],
        pageKey: "floor-a:0",
        subtype: "FreeText",
      },
      {
        walkthroughId: "walk-a",
        annotationIds: [],
        pageKey: "floor-a:0",
      },
    ]);

    window.removeEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      listener,
    );
  });

  it("fails closed for missing, malformed, and mismatched selection details", () => {
    const onSelectionChange = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-a:0"
        activeTool="select"
        annotations={[annotation({ id: "annotation-a" })]}
        selectedAnnotationIds={new Set()}
        onSelectionChange={onSelectionChange}
        onAnnotationsChange={vi.fn()}
      />,
      { walkthroughId: "walk-a" },
    );

    for (const detail of [
      undefined,
      null,
      "walk-a",
      {},
      { walkthroughId: "walk-b", annotationIds: ["annotation-a"] },
      { walkthroughId: "walk-a", annotationIds: "annotation-a" },
      { walkthroughId: "walk-a", pageKey: 1 },
      { walkthroughId: "walk-a", selectionMode: "toggle" },
    ]) {
      expect(() =>
        window.dispatchEvent(
          new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
            detail,
          }),
        ),
      ).not.toThrow();
    }
    expect(onSelectionChange).not.toHaveBeenCalled();

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          walkthroughId: "walk-a",
          annotationIds: ["annotation-a"],
          pageKey: "floor-a:0",
        },
      }),
    );
    expect(onSelectionChange).toHaveBeenCalledWith(["annotation-a"]);
  });

  it("blocks imported PDF edit interactions in readonly mode", () => {
    const onAnnotationsChange = vi.fn();
    const onCommitEdit = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation()]}
        selectedAnnotationId="annotation-1"
        onAnnotationsChange={onAnnotationsChange}
        onCommitEdit={onCommitEdit}
      />,
      { mode: "readonly" },
    );

    expect(
      document.querySelector("[data-pdf-imported-annotation-selection-box]"),
    ).toBeNull();
    const target = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(target.style.pointerEvents).toBe("none");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    expect(onCommitEdit).not.toHaveBeenCalled();
  });

  it("keeps selection available but disables transforms without a persistence boundary", () => {
    const onAnnotationsChange = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation()]}
        selectedAnnotationId="annotation-1"
        onAnnotationsChange={onAnnotationsChange}
      />,
    );

    expect(
      document.querySelector("[data-pdf-imported-annotation-selection-box]"),
    ).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "Select imported PDF annotation: Panel note",
      }),
    ).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onAnnotationsChange).not.toHaveBeenCalled();
  });

  it("commits pointer and keyboard transforms with finite page geometry", () => {
    const onAnnotationsChange = vi.fn();
    const onCommitEdit = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation()]}
        selectedAnnotationId="annotation-1"
        onAnnotationsChange={onAnnotationsChange}
        onCommitEdit={onCommitEdit}
      />,
    );
    const target = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    Object.defineProperty(target, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(target, "releasePointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    const layer = document.querySelector(
      "[data-pdf-imported-annotation-layer]",
    ) as HTMLElement;
    vi.spyOn(layer, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 200,
      bottom: 200,
      width: 200,
      height: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(target, { pointerId: 4, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(target, { pointerId: 4, clientX: 30, clientY: 25 });
    fireEvent.pointerUp(target, { pointerId: 4, clientX: 30, clientY: 25 });

    expect(onCommitEdit).toHaveBeenCalledWith({
      before: expect.objectContaining({ left: 10, top: 12 }),
      after: expect.objectContaining({ left: 20, top: 17 }),
    });

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onCommitEdit).toHaveBeenLastCalledWith({
      before: expect.objectContaining({ left: 10 }),
      after: expect.objectContaining({ left: 11 }),
    });
  });

  it("renders a nondestructive persisted-transform indicator and retry status", () => {
    const onRetry = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ left: 30, hidden: true, editRevision: 2 })]}
        selectedAnnotationId={null}
        onAnnotationsChange={vi.fn()}
        onCommitEdit={vi.fn()}
        saveStatus="error"
        saveMessage="Could not save imported PDF edits."
        onRetry={onRetry}
      />,
    );

    expect(
      document.querySelector("[data-pdf-imported-annotation-source-mask]"),
    ).toBeTruthy();
    expect(
      document.querySelector("[data-pdf-imported-annotation-live-paint]"),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry PDF edit" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("masks the source pixels and repaints transformed geometry at the saved location", () => {
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "ink-1",
            subtype: "Ink",
            left: 60,
            top: 50,
            width: 40,
            height: 30,
            sourceBox: { left: 10, top: 12, width: 30, height: 20 },
            editRevision: 3,
            geometryPaths: [
              [
                { x: 0, y: 0 },
                { x: 30, y: 20 },
              ],
            ],
            metadata: { color: "#ef4444", borderWidth: 3 },
          }),
        ]}
        selectedAnnotationId={null}
        onAnnotationsChange={vi.fn()}
      />,
    );

    const mask = document.querySelector(
      "[data-pdf-imported-annotation-source-mask='ink-1']",
    );
    const paint = document.querySelector(
      "[data-pdf-imported-annotation-live-paint='ink-1']",
    );
    expect(mask).toBeTruthy();
    expect(mask?.getAttribute("x")).toBe("6");
    expect(paint).toBeTruthy();
    expect(paint?.querySelector("svg")?.getAttribute("x")).toBe("60");
    expect(paint?.querySelector("svg")?.getAttribute("width")).toBe("40");
  });

  it("does not expose transform handles for annotations that cannot be repainted", () => {
    const onCommitEdit = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        walkthroughId="walkthrough-1"
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ subtype: "Stamp" })]}
        selectedAnnotationId="annotation-1"
        onAnnotationsChange={vi.fn()}
        onCommitEdit={onCommitEdit}
      />,
    );

    expect(
      document.querySelector("[data-pdf-imported-annotation-selection-box]"),
    ).toBeNull();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onCommitEdit).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Delete" });
    expect(onCommitEdit).toHaveBeenCalledWith({
      before: expect.objectContaining({ id: "annotation-1" }),
      after: expect.objectContaining({ id: "annotation-1", hidden: true }),
    });
  });
});
