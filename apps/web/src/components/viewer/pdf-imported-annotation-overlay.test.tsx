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
});
