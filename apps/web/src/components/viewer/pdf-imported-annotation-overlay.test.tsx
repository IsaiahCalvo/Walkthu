// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfImportedAnnotationOverlay } from "./pdf-imported-annotation-overlay";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";

function annotation(overrides: Partial<PdfImportedAnnotation> = {}): PdfImportedAnnotation {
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
        onAnnotationsChange={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(button.getAttribute("data-pdf-imported-annotation-points")).toBe(
      "0.1,0.1 0.9,0.5",
    );
    expect(button.getAttribute("data-pdf-imported-annotation-stroke-width")).toBe(
      "6",
    );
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

  it("renders selection handles and clears selection on Escape", () => {
    const onSelect = vi.fn();
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ id: "note-1" })]}
        selectedAnnotationId="note-1"
        onSelect={onSelect}
        onAnnotationsChange={vi.fn()}
      />,
    );

    expect(document.querySelector("[data-pdf-imported-annotation-selection-box]")).toBeTruthy();
    expect(document.querySelectorAll("[data-pdf-imported-annotation-handle]")).toHaveLength(8);

    fireEvent.keyDown(window, { key: "Escape" });

    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("reflects marquee-driven multi-selection events for imported PDF annotations", () => {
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
        onAnnotationsChange={vi.fn()}
      />,
    );

    expect(
      document.querySelectorAll("[data-pdf-imported-annotation-selection-box]"),
    ).toHaveLength(2);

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
});
