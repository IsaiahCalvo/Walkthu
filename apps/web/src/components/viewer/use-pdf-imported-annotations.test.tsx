// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RawPdfAnnotation } from "./pdf-imported-annotations";
import {
  usePdfImportedAnnotations,
  type PdfAnnotationPage,
} from "./use-pdf-imported-annotations";

const listImportedAnnotationEditsAction = vi.fn();

vi.mock("@/app/actions/annotation-actions", () => ({
  listImportedAnnotationEditsAction: (...args: unknown[]) =>
    listImportedAnnotationEditsAction(...args),
  saveImportedAnnotationEditAction: vi.fn(),
}));

function page(
  getAnnotations: PdfAnnotationPage["getAnnotations"],
): PdfAnnotationPage {
  return {
    getAnnotations,
    getViewport: ({ scale }) => ({
      width: 100 * scale,
      height: 100 * scale,
      convertToViewportRectangle: ([x1, y1, x2, y2]) => [
        x1 * scale,
        y1 * scale,
        x2 * scale,
        y2 * scale,
      ],
      convertToViewportPoint: (x, y) => [x * scale, y * scale],
    }),
  };
}

function HookHarness({
  pdfPage,
  walkthroughId,
  editsEnabled,
}: {
  pdfPage: PdfAnnotationPage;
  walkthroughId?: string;
  editsEnabled?: boolean;
}) {
  const {
    annotations,
    selectedAnnotationId,
    setAnnotations,
    setSelectedAnnotationId,
    loadAnnotations,
    applyEditsLocal,
  } = usePdfImportedAnnotations({
    floorId: "floor-1",
    pageIndex: 0,
    pageKey: "floor-1:0",
    viewportScale: 2,
    walkthroughId,
    editsEnabled,
  });

  return (
    <div>
      <span data-testid="count">{annotations.length}</span>
      <span data-testid="first-left">{annotations[0]?.left ?? "none"}</span>
      <span data-testid="first-hidden">
        {String(annotations[0]?.hidden ?? false)}
      </span>
      <span data-testid="selected">{selectedAnnotationId ?? "none"}</span>
      <button type="button" onClick={() => void loadAnnotations(pdfPage)}>
        Load
      </button>
      <button
        type="button"
        onClick={() =>
          setAnnotations([
            {
              id: "manual",
              subtype: "Text",
              label: "Manual",
              contents: "Manual",
              left: 1,
              top: 2,
              width: 3,
              height: 4,
              rotation: 0,
              sourceBox: { left: 1, top: 2, width: 3, height: 4 },
              originalRect: [1, 2, 3, 4],
              metadata: {},
            },
          ])
        }
      >
        Replace
      </button>
      <button type="button" onClick={() => setSelectedAnnotationId("manual")}>
        Select
      </button>
      <button
        type="button"
        onClick={() =>
          applyEditsLocal([
            {
              sourceId: "annotation-1",
              box: { leftPct: 0.5, topPct: 0.5, widthPct: 0.2, heightPct: 0.2 },
              rotationDeg: 0,
              hidden: false,
            },
          ])
        }
      >
        ApplyEdit
      </button>
    </div>
  );
}

describe("usePdfImportedAnnotations", () => {
  beforeEach(() => {
    listImportedAnnotationEditsAction.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("loads and maps annotations once per page", async () => {
    const annotations: RawPdfAnnotation[] = [
      {
        rect: [10, 20, 30, 50],
        subtype: "FreeText",
        contentsObj: { str: "Panel note" },
      },
    ];
    const getAnnotations = vi.fn(async () => annotations);
    render(<HookHarness pdfPage={page(getAnnotations)} />);

    const loadButton = screen.getByRole("button", { name: "Load" });
    fireEvent.click(loadButton);
    fireEvent.click(loadButton);

    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });
    expect(getAnnotations).toHaveBeenCalledTimes(1);
    expect(getAnnotations).toHaveBeenCalledWith({ intent: "display" });
    expect(screen.getByTestId("first-left").textContent).toBe("20");
    // Edits are disabled by default — no owner fetch fired.
    expect(listImportedAnnotationEditsAction).not.toHaveBeenCalled();
  });

  it("allows retry after a failed load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const getAnnotations = vi
      .fn<PdfAnnotationPage["getAnnotations"]>()
      .mockRejectedValueOnce(new Error("nope"))
      .mockResolvedValueOnce([
        { id: "annotation-1", rect: [1, 1, 3, 3], subtype: "Text" },
      ]);
    render(<HookHarness pdfPage={page(getAnnotations)} />);

    const loadButton = screen.getByRole("button", { name: "Load" });
    fireEvent.click(loadButton);
    await waitFor(() => {
      expect(warn).toHaveBeenCalledWith(
        "[pdf:annotations:load-failed]",
        expect.objectContaining({ pageKey: "floor-1:0" }),
      );
    });

    fireEvent.click(loadButton);
    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });
    expect(getAnnotations).toHaveBeenCalledTimes(2);
  });

  it("exposes annotation and selected-id setters for overlay edits", () => {
    render(<HookHarness pdfPage={page(vi.fn(async () => []))} />);

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));

    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(screen.getByTestId("selected").textContent).toBe("manual");
  });

  it("hydrates persisted edits after load and applies them to page px", async () => {
    listImportedAnnotationEditsAction.mockResolvedValue({
      ok: true,
      edits: [
        {
          sourceId: "annotation-1",
          // Viewport at scale 2 is 200×200 → leftPct 0.4 = 80px.
          box: { leftPct: 0.4, topPct: 0.1, widthPct: 0.2, heightPct: 0.2 },
          rotationDeg: 45,
          hidden: false,
        },
      ],
    });
    render(
      <HookHarness
        pdfPage={page(
          vi.fn(async () => [
            { id: "annotation-1", rect: [10, 20, 30, 50], subtype: "Ink" },
          ]),
        )}
        walkthroughId="walkthrough-1"
        editsEnabled
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Load" }));

    await waitFor(() => {
      expect(screen.getByTestId("first-left").textContent).toBe("80");
    });
    expect(listImportedAnnotationEditsAction).toHaveBeenCalledWith({
      walkthroughId: "walkthrough-1",
      floorId: "floor-1",
      pageIndex: 0,
    });
  });

  it("still renders raw annotations when the edits fetch fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    listImportedAnnotationEditsAction.mockRejectedValue(new Error("offline"));
    render(
      <HookHarness
        pdfPage={page(
          vi.fn(async () => [
            { id: "annotation-1", rect: [10, 20, 30, 50], subtype: "Ink" },
          ]),
        )}
        walkthroughId="walkthrough-1"
        editsEnabled
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Load" }));

    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });
    expect(screen.getByTestId("first-left").textContent).toBe("20");
    expect(warn).toHaveBeenCalledWith(
      "[pdf:annotations:edits-load-failed]",
      expect.objectContaining({ pageKey: "floor-1:0" }),
    );
  });

  it("applies local edits (optimistic + rollback path) after load", async () => {
    render(
      <HookHarness
        pdfPage={page(
          vi.fn(async () => [
            { id: "annotation-1", rect: [10, 20, 30, 50], subtype: "Ink" },
          ]),
        )}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Load" }));
    await waitFor(() => {
      expect(screen.getByTestId("count").textContent).toBe("1");
    });

    fireEvent.click(screen.getByRole("button", { name: "ApplyEdit" }));
    // Viewport at scale 2 is 200×200 → leftPct 0.5 = 100px.
    expect(screen.getByTestId("first-left").textContent).toBe("100");
  });
});
