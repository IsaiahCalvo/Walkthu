// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  useEffect,
  useState,
  useRef,
  type ComponentProps,
  type ReactElement,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PdfImportedAnnotationSelectionBox } from "./pdf-imported-annotation-overlay-components";
import { PdfImportedAnnotationOverlay } from "./pdf-imported-annotation-overlay";
import { useImportedPaste } from "./stroke-layer/use-imported-paste";
import { clearCopiedMarks } from "./stroke-layer/mark-clipboard";
import { ImportedPdfAnnotationEditProvider } from "./pdf-imported-annotation-overlay-edit-context";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { duplicatePickedPdfMarks, holdPick, pickedOn, removePickedPdfMarks, restylePickedPdfMarks } from "./selection/pick-move";
import { usePdfPickGrip } from "./selection/pdf-pick-grip";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider, type ViewerMode } from "./viewer-mode";
import {
  usePdfImportedAnnotations,
  type PdfAnnotationPage,
} from "./use-pdf-imported-annotations";

const mocks = vi.hoisted(() => ({ commit: vi.fn() }));
vi.mock("@/app/actions/imported-pdf-annotation-actions", () => ({
  commitImportedPdfAnnotationEditsAction: mocks.commit,
}));

const WALKTHROUGH_ID = "11111111-1111-4111-8111-111111111111";
const FLOOR_ID = "22222222-2222-4222-8222-222222222222";
const ASSET_ID = "33333333-3333-4333-8333-333333333333";
const SOURCE_ASSET_ID = "44444444-4444-4444-8444-444444444444";

const PAGE_KEY = `${FLOOR_ID}:0`;
/** What the mark layer does for an arrow key: every picked thing takes one step. */
function nudgeRight(groupId = "step") {
  fireEvent.keyDown(window, { key: "ArrowRight" });
  act(() => holdPick(WALKTHROUGH_ID, ["imported"], PAGE_KEY)?.mover.drop(1 / 200, 0, groupId));
}

function render(
  ui: ReactElement,
  {
    walkthroughId = "walkthrough-1",
    isActive = true,
  }: { walkthroughId?: string | null; isActive?: boolean } = {},
) {
  const wrap = (nextUi: ReactElement) => (
    <ViewerActiveStateProvider value={{ walkthroughId, isActive }}>
      {nextUi}
    </ViewerActiveStateProvider>
  );
  const result = rtlRender(wrap(ui));
  return {
    ...result,
    rerender: (nextUi: ReactElement) => result.rerender(wrap(nextUi)),
  };
}

function renderEditable(
  ui: ReactElement,
  {
    isActive = true,
    mode = "edit",
    editsByAssetPage,
  }: {
    isActive?: boolean;
    mode?: ViewerMode;
    editsByAssetPage?: ComponentProps<
      typeof ImportedPdfAnnotationEditProvider
    >["editsByAssetPage"];
  } = {},
) {
  const wrap = (nextUi: ReactElement, nextIsActive = isActive) => (
    <ViewerModeProvider value={{ mode }}>
      <ViewerActiveStateProvider
        value={{ walkthroughId: WALKTHROUGH_ID, isActive: nextIsActive }}
      >
        <ImportedPdfAnnotationEditProvider
          walkthroughId={WALKTHROUGH_ID}
          editsByAssetPage={editsByAssetPage}
          floors={[
            {
              id: FLOOR_ID,
              active_asset_id: ASSET_ID,
              floor_assets: [
                { id: ASSET_ID, source_asset_id: SOURCE_ASSET_ID },
              ],
            },
          ]}
        >
          {nextUi}
        </ImportedPdfAnnotationEditProvider>
      </ViewerActiveStateProvider>
    </ViewerModeProvider>
  );
  const result = rtlRender(wrap(ui));
  return {
    ...result,
    rerenderEditable: (nextUi: ReactElement, nextIsActive = isActive) =>
      result.rerender(wrap(nextUi, nextIsActive)),
  };
}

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

function StatefulEditableOverlay({
  selected = true,
}: {
  selected?: boolean;
}) {
  const [annotations, setAnnotations] = useState([
    annotation({
      id: "note-1",
      sourceBox: { left: 10, top: 12, width: 30, height: 20 },
      editRevision: 0,
    }),
  ]);
  return (
    <PdfImportedAnnotationOverlay
      width={200}
      height={200}
      userScale={1}
      pageKey={`${FLOOR_ID}:0`}
      activeTool="select"
      annotations={annotations}
      selectedAnnotationId={selected ? "note-1" : null}
      onAnnotationsChange={setAnnotations}
    />
  );
}

function MultiAnnotationEditableOverlay() {
  const [annotations, setAnnotations] = useState([
    annotation({
      id: "dragged-1",
      label: "Dragged annotation",
      sourceBox: { left: 10, top: 12, width: 30, height: 20 },
      editRevision: 0,
    }),
    annotation({
      id: "keyboard-primary",
      label: "Keyboard primary",
      left: 60,
      sourceBox: { left: 60, top: 12, width: 30, height: 20 },
      editRevision: 0,
    }),
  ]);
  return (
    <PdfImportedAnnotationOverlay
      width={200}
      height={200}
      userScale={1}
      pageKey={`${FLOOR_ID}:0`}
      activeTool="select"
      annotations={annotations}
      selectedAnnotationId="keyboard-primary"
      selectedAnnotationIds={new Set(["dragged-1", "keyboard-primary"])}
      onAnnotationsChange={setAnnotations}
    />
  );
}

function LoadedEditableOverlay({ pdfPage }: { pdfPage: PdfAnnotationPage }) {
  const {
    annotations,
    annotationAppearances,
    loadAnnotationAppearances,
    loadAnnotations,
    setAnnotations,
  } = usePdfImportedAnnotations({
    floorId: FLOOR_ID,
    pageIndex: 0,
    pageKey: `${FLOOR_ID}:0`,
    viewportScale: 1,
  });
  useEffect(() => {
    void loadAnnotations(pdfPage);
  }, [loadAnnotations, pdfPage]);
  return (
    <>
      <output data-testid="loaded-left">{annotations[0]?.left ?? "none"}</output>
      <output data-testid="loaded-revision">
        {annotations[0]?.editRevision ?? "none"}
      </output>
      <output data-testid="appearance-width">
        {annotationAppearances.values().next().value?.canvas.width ?? "none"}
      </output>
      <button
        type="button"
        onClick={() => void loadAnnotationAppearances(pdfPage)}
      >
        Load appearances
      </button>
      <PdfImportedAnnotationOverlay
        width={200}
        height={160}
        userScale={1}
        pageKey={`${FLOOR_ID}:0`}
        activeTool="select"
        annotations={annotations}
        selectedAnnotationId="note-1"
        onAnnotationsChange={setAnnotations}
      />
    </>
  );
}

function RemountableLoadedEditableOverlay({
  pdfPage,
}: {
  pdfPage: PdfAnnotationPage;
}) {
  const [generation, setGeneration] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setGeneration((value) => value + 1)}>
        Remount page
      </button>
      <LoadedEditableOverlay key={generation} pdfPage={pdfPage} />
    </>
  );
}

function editablePdfPageFixture() {
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  const getAnnotations = vi.fn(async () => [
    {
      id: "note-1",
      rect: [10, 20, 40, 40] as [number, number, number, number],
      subtype: "FreeText",
      contentsObj: { str: "Panel note" },
    },
  ]);
  const pdfPage: PdfAnnotationPage = {
    getAnnotations,
    getViewport: ({ scale }) => ({
      width: 200 * scale,
      height: 160 * scale,
      convertToViewportRectangle: ([x1, y1, x2, y2]) => [
        x1 * scale,
        y1 * scale,
        x2 * scale,
        y2 * scale,
      ],
      convertToViewportPoint: (x, y) => [x * scale, y * scale],
    }),
    getOperatorList: vi.fn(async () => ({
      fnArray: [80, 81],
      argsArray: [["note-1"], null],
    })),
    render: vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })),
  };
  return { drawImage, pdfPage };
}

describe("PdfImportedAnnotationOverlay", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    cleanup();
    clearCopiedMarks();
  });

  it("lets selected handles extend beyond the paper without a paint clip", () => {
    const { container } = renderEditable(<PdfImportedAnnotationOverlay
      width={200} height={200} userScale={1} pageKey={`${FLOOR_ID}:0`}
      activeTool="select" annotations={[annotation({ id: "8R", subtype: "Square", left: 0, top: 0 })]}
      selectedAnnotationId="8R" onAnnotationsChange={vi.fn()} />);
    const overlay = container.querySelector<HTMLElement>("[data-pdf-imported-annotation-layer]")!;
    expect(overlay.style.overflow).toBe("visible");
    expect(overlay.style.contain).not.toContain("paint");
    expect(overlay.querySelector("[data-pdf-imported-annotation-selection-box]")).not.toBeNull();
  });

  it("allows readonly selection but hides and blocks edit controls", () => {
    const onSelect = vi.fn();
    const onAnnotationsChange = vi.fn();
    rtlRender(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerActiveStateProvider
          value={{ walkthroughId: WALKTHROUGH_ID, isActive: true }}
        >
          <ImportedPdfAnnotationEditProvider
            walkthroughId={WALKTHROUGH_ID}
            floors={[
              {
                id: FLOOR_ID,
                active_asset_id: ASSET_ID,
                floor_assets: [
                  { id: ASSET_ID, source_asset_id: SOURCE_ASSET_ID },
                ],
              },
            ]}
          >
            <PdfImportedAnnotationOverlay
              width={200}
              height={200}
              userScale={1}
              pageKey={`${FLOOR_ID}:0`}
              activeTool="select"
              annotations={[annotation({ id: "note-1" })]}
              selectedAnnotationId="note-1"
              onSelect={onSelect}
              onAnnotationsChange={onAnnotationsChange}
            />
          </ImportedPdfAnnotationEditProvider>
        </ViewerActiveStateProvider>
      </ViewerModeProvider>,
    );

    const hitTarget = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(hitTarget.style.pointerEvents).toBe("auto");
    expect(
      document.querySelector("[data-pdf-imported-annotation-selection-box]"),
    ).toBeNull();
    expect(screen.queryByRole("toolbar", { name: "Selection actions" })).toBeNull();
    fireEvent.pointerDown(hitTarget, { pointerId: 4, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(hitTarget, { pointerId: 4, clientX: 40, clientY: 40 });
    fireEvent.pointerUp(hitTarget, { pointerId: 4, clientX: 40, clientY: 40 });
    fireEvent.click(hitTarget);
    expect(onSelect).toHaveBeenCalledWith("note-1");
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    expect(mocks.commit).not.toHaveBeenCalled();
  });

  it("persists a drag and applies the authoritative geometry", async () => {
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "note-1",
          box: {
            leftPct: 0.1,
            topPct: 0.11,
            widthPct: 0.15,
            heightPct: 0.1,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-15T18:00:00.000Z",
        },
      ],
    });
    renderEditable(<StatefulEditableOverlay />);
    const dragTarget = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    Object.defineProperty(dragTarget, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(dragTarget, "releasePointerCapture", {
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

    fireEvent.pointerDown(dragTarget, {
      pointerId: 3,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(dragTarget, {
      pointerId: 3,
      clientX: 30,
      clientY: 30,
    });
    fireEvent.pointerUp(dragTarget, {
      pointerId: 3,
      clientX: 30,
      clientY: 30,
    });

    await waitFor(() =>
      expect(document.querySelector("[data-pdf-imported-annotation-save-status='saved']")).not.toBeNull(),
    );
    expect(mocks.commit).toHaveBeenCalledWith(
      expect.objectContaining({
        walkthroughId: WALKTHROUGH_ID,
        floorId: FLOOR_ID,
        assetId: ASSET_ID,
        sourceAssetId: SOURCE_ASSET_ID,
        pageIndex: 0,
        edits: [
          expect.objectContaining({
            sourceId: "note-1",
            box: expect.objectContaining({ leftPct: 0.1, topPct: 0.11 }),
            expectedRevision: 0,
          }),
        ],
      }),
    );
    expect(dragTarget.parentElement?.style.left).toBe("20px");
    expect(dragTarget.parentElement?.style.top).toBe("22px");
  });

  it("keeps confirmed revisions authoritative across consecutive saves, remount, and appearance reload", async () => {
    const { drawImage, pdfPage } = editablePdfPageFixture();
    mocks.commit
      .mockResolvedValueOnce({
        ok: true,
        idempotent: false,
        edits: [
          {
            sourceId: "note-1",
            box: {
              leftPct: 0.055,
              topPct: 0.125,
              widthPct: 0.15,
              heightPct: 0.125,
            },
            rotationDeg: 0,
            hidden: false,
            revision: 1,
            updatedAt: "2026-07-15T19:00:00.000Z",
          },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        idempotent: false,
        edits: [
          {
            sourceId: "note-1",
            box: {
              leftPct: 0.06,
              topPct: 0.125,
              widthPct: 0.15,
              heightPct: 0.125,
            },
            rotationDeg: 0,
            hidden: false,
            revision: 2,
            updatedAt: "2026-07-15T19:01:00.000Z",
          },
        ],
      });
    renderEditable(<RemountableLoadedEditableOverlay pdfPage={pdfPage} />);

    await waitFor(() => {
      expect(screen.getByTestId("loaded-left").textContent).toBe("10");
      expect(screen.getByTestId("loaded-revision").textContent).toBe("0");
    });
    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() => {
      expect(screen.getByTestId("appearance-width").textContent).toBe("60");
    });
    expect(drawImage.mock.calls.at(-1)?.[1]).toBe(20);

    nudgeRight();
    await waitFor(() => {
      expect(mocks.commit).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("loaded-revision").textContent).toBe("1");
      expect(
        document.querySelector(
          "[data-pdf-imported-annotation-save-status='saved']",
        ),
      ).not.toBeNull();
    });
    nudgeRight();
    await waitFor(() => {
      expect(mocks.commit).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId("loaded-revision").textContent).toBe("2");
      expect(
        document.querySelector(
          "[data-pdf-imported-annotation-save-status='saved']",
        ),
      ).not.toBeNull();
    });
    expect(mocks.commit.mock.calls[0]?.[0].edits[0].expectedRevision).toBe(0);
    expect(mocks.commit.mock.calls[1]?.[0].edits[0].expectedRevision).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Remount page" }));
    await waitFor(() => {
      expect(screen.getByTestId("loaded-left").textContent).toBe("12");
      expect(screen.getByTestId("loaded-revision").textContent).toBe("2");
    });
    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() => {
      expect(screen.getByTestId("appearance-width").textContent).toBe("60");
      expect(drawImage).toHaveBeenCalledTimes(2);
    });
    expect(drawImage.mock.calls.at(-1)?.[1]).toBe(20);
  });

  it("reloads a rotated appearance from the source crop before applying its edit transform", async () => {
    const { drawImage, pdfPage } = editablePdfPageFixture();
    renderEditable(<LoadedEditableOverlay pdfPage={pdfPage} />, {
      editsByAssetPage: {
        [`${ASSET_ID}:0`]: [
          {
            walkthroughId: WALKTHROUGH_ID,
            floorId: FLOOR_ID,
            assetId: ASSET_ID,
            sourceAssetId: SOURCE_ASSET_ID,
            pageIndex: 0,
            sourceId: "note-1",
            box: {
              leftPct: 0.25,
              topPct: 0.25,
              widthPct: 0.2,
              heightPct: 0.1875,
            },
            rotationDeg: 90,
            hidden: false,
            revision: 3,
            updatedAt: "2026-07-15T20:03:00.000Z",
          },
        ],
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("loaded-left").textContent).toBe("50");
      expect(screen.getByTestId("loaded-revision").textContent).toBe("3");
    });
    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() => {
      expect(screen.getByTestId("appearance-width").textContent).toBe("60");
      expect(drawImage).toHaveBeenCalledTimes(1);
    });

    expect(drawImage.mock.calls[0]?.slice(1, 5)).toEqual([20, 40, 60, 40]);
    const annotationButton = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(annotationButton.parentElement?.style.left).toBe("50px");
    expect(annotationButton.parentElement?.style.top).toBe("40px");
    expect(annotationButton.parentElement?.style.width).toBe("40px");
    expect(annotationButton.parentElement?.style.height).toBe("30px");
    expect(annotationButton.parentElement?.style.transform).toBe("rotate(90deg)");
  });

  it("steps every picked mark with one save", async () => {
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "array-first",
          box: { leftPct: 0.055, topPct: 0.06, widthPct: 0.15, heightPct: 0.1 },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-15T20:00:00.000Z",
        },
        {
          sourceId: "primary-2",
          box: {
            leftPct: 0.105,
            topPct: 0.06,
            widthPct: 0.15,
            heightPct: 0.1,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-15T20:00:00.000Z",
        },
      ],
    });
    renderEditable(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey={`${FLOOR_ID}:0`}
        activeTool="select"
        annotations={[
          annotation({ id: "array-first", editRevision: 0 }),
          annotation({ id: "primary-2", left: 20, editRevision: 0 }),
        ]}
        selectedAnnotationId="primary-2"
        selectedAnnotationIds={new Set(["array-first", "primary-2"])}
        onAnnotationsChange={vi.fn()}
      />,
    );

    nudgeRight();

    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    expect(mocks.commit.mock.calls[0]?.[0].edits).toMatchObject([
      { sourceId: "array-first", expectedRevision: 0, box: { leftPct: 0.055 } },
      { sourceId: "primary-2", expectedRevision: 0, box: { leftPct: 0.105 } },
    ]);
  });

  it("sequences immediate keyboard edits from the live authoritative revision", async () => {
    let resolveFirst!: (value: unknown) => void;
    const firstSave = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    mocks.commit
      .mockReturnValueOnce(firstSave)
      .mockResolvedValueOnce({
        ok: true,
        idempotent: false,
        edits: [
          {
            sourceId: "note-1",
            box: {
              leftPct: 0.06,
              topPct: 0.06,
              widthPct: 0.15,
              heightPct: 0.1,
            },
            rotationDeg: 0,
            hidden: false,
            revision: 2,
            updatedAt: "2026-07-15T20:02:00.000Z",
          },
        ],
      });
    renderEditable(<StatefulEditableOverlay />);

    nudgeRight();
    nudgeRight();

    expect(mocks.commit).toHaveBeenCalledTimes(1);
    expect(mocks.commit.mock.calls[0]?.[0].edits[0]).toMatchObject({
      expectedRevision: 0,
      box: { leftPct: 0.055 },
    });
    resolveFirst({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "note-1",
          box: {
            leftPct: 0.055,
            topPct: 0.06,
            widthPct: 0.15,
            heightPct: 0.1,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-15T20:01:00.000Z",
        },
      ],
    });
    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(2));
    expect(mocks.commit.mock.calls[1]?.[0].edits[0]).toMatchObject({
      expectedRevision: 1,
      box: { leftPct: 0.06 },
    });
  });

  it("saves both duplicates when the second is requested while the first is saving", async () => {
    let finishFirst!: () => void;
    const saving = new Promise<void>(resolve => { finishFirst = resolve; });
    let calls = 0;
    mocks.commit.mockImplementation(async ({ edits }) => {
      if (++calls === 1) await saving;
      return { ok: true, edits: edits.map((edit: object) => ({
        ...edit, revision: 1, updatedAt: "2026-11-19T00:00:00Z",
      })) };
    });
    renderEditable(<PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
      pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={[annotation({ id: "8R", subtype: "Square" })]}
      selectedAnnotationId="8R" onAnnotationsChange={vi.fn()} />);
    const duplicate = document.querySelector<HTMLButtonElement>('[aria-label="Duplicate"]')!;
    fireEvent.click(duplicate);
    expect(mocks.commit).toHaveBeenCalledTimes(1);
    fireEvent.click(duplicate);
    expect(mocks.commit).toHaveBeenCalledTimes(1);
    finishFirst();
    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(2));
    const copies = mocks.commit.mock.calls.map(([input]) => input.edits[0]);
    expect(copies[0].sourceId).not.toEqual(copies[1].sourceId);
    expect(copies.every(copy => copy.copySourceId === "8R" && copy.expectedRevision === 0)).toBe(true);
  });

  it("drops queued keyboard edits when the page unmounts during a save", async () => {
    let resolveFirst!: (value: unknown) => void;
    const firstSave = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    mocks.commit.mockReturnValueOnce(firstSave);
    const { unmount } = renderEditable(<StatefulEditableOverlay />);

    nudgeRight();
    nudgeRight();
    expect(mocks.commit).toHaveBeenCalledTimes(1);

    unmount();
    resolveFirst({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "note-1",
          box: {
            leftPct: 0.055,
            topPct: 0.06,
            widthPct: 0.15,
            heightPct: 0.1,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-15T20:04:00.000Z",
        },
      ],
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mocks.commit).toHaveBeenCalledTimes(1);
  });

  it("does not commit a click or sub-pixel drag", () => {
    renderEditable(<StatefulEditableOverlay />);
    const dragTarget = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    Object.defineProperty(dragTarget, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(dragTarget, "releasePointerCapture", {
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

    fireEvent.pointerDown(dragTarget, {
      pointerId: 9,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(dragTarget, {
      pointerId: 9,
      clientX: 20.25,
      clientY: 20.25,
    });
    fireEvent.pointerUp(dragTarget, {
      pointerId: 9,
      clientX: 20.25,
      clientY: 20.25,
    });

    expect(mocks.commit).not.toHaveBeenCalled();
  });

  it("keeps an unrelated pointer drag active when a keyboard shortcut fires", async () => {
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "dragged-1",
          box: {
            leftPct: 0.1,
            topPct: 0.11,
            widthPct: 0.15,
            heightPct: 0.1,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-15T20:05:00.000Z",
        },
      ],
    });
    renderEditable(<MultiAnnotationEditableOverlay />);
    const dragTarget = screen.getByRole("button", {
      name: "Select imported PDF annotation: Dragged annotation",
    });
    Object.defineProperty(dragTarget, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(dragTarget, "releasePointerCapture", {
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

    fireEvent.pointerDown(dragTarget, {
      pointerId: 10,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(dragTarget, {
      pointerId: 10,
      clientX: 25,
      clientY: 25,
    });
    nudgeRight();

    expect(mocks.commit).not.toHaveBeenCalled();

    fireEvent.pointerMove(dragTarget, {
      pointerId: 10,
      clientX: 30,
      clientY: 30,
    });
    fireEvent.pointerUp(dragTarget, {
      pointerId: 10,
      clientX: 30,
      clientY: 30,
    });

    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    expect(mocks.commit.mock.calls[0]?.[0].edits[0]).toMatchObject({
      sourceId: "dragged-1",
      expectedRevision: 0,
      box: { leftPct: 0.1, topPct: 0.11 },
    });
  });

  it("keeps an authoritative absent conflict across remount and appearance reload", async () => {
    const { drawImage, pdfPage } = editablePdfPageFixture();
    mocks.commit.mockResolvedValueOnce({
      ok: false,
      conflict: true,
      reason: "Imported PDF annotation was removed.",
      currentEdits: [
        { sourceId: "note-1", present: false, revision: 0 },
      ],
    });
    renderEditable(<RemountableLoadedEditableOverlay pdfPage={pdfPage} />, {
      editsByAssetPage: {
        [`${ASSET_ID}:0`]: [
          {
            walkthroughId: WALKTHROUGH_ID,
            floorId: FLOOR_ID,
            assetId: ASSET_ID,
            sourceAssetId: SOURCE_ASSET_ID,
            pageIndex: 0,
            sourceId: "note-1",
            box: {
              leftPct: 0.5,
              topPct: 0.125,
              widthPct: 0.15,
              heightPct: 0.125,
            },
            rotationDeg: 0,
            hidden: false,
            revision: 3,
            updatedAt: "2026-07-15T19:02:00.000Z",
          },
        ],
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("loaded-left").textContent).toBe("100");
      expect(screen.getByTestId("loaded-revision").textContent).toBe("3");
    });
    nudgeRight();
    await waitFor(() => {
      expect(mocks.commit).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("loaded-left").textContent).toBe("10");
      expect(screen.getByTestId("loaded-revision").textContent).toBe("0");
    });
    expect(mocks.commit.mock.calls[0]?.[0].edits[0].expectedRevision).toBe(3);

    fireEvent.click(screen.getByRole("button", { name: "Remount page" }));
    await waitFor(() => {
      expect(screen.getByTestId("loaded-left").textContent).toBe("10");
      expect(screen.getByTestId("loaded-revision").textContent).toBe("0");
    });
    fireEvent.click(screen.getByRole("button", { name: "Load appearances" }));
    await waitFor(() => expect(drawImage).toHaveBeenCalledTimes(1));
    expect(drawImage.mock.calls[0]?.[1]).toBe(20);
  });

  it("keeps a captured side handle mounted across the small-mark threshold until release", () => {
    const box = (width: number, moving: boolean) => (
      <PdfImportedAnnotationSelectionBox
        selectedAnnotation={annotation()}
        selectedBox={{ left: 10, top: 10, width, height: 55 }}
        capturedHandle={moving ? "resize-w" : undefined}
        onAngle={vi.fn()} startDrag={vi.fn()} moveDrag={vi.fn()} stopDrag={vi.fn()}
      />
    );
    const { rerender } = rtlRender(box(70, false));
    const west = screen.getByRole("button", { name: "Resize imported PDF annotation resize-w" });
    rerender(box(25, true));
    expect(screen.getByRole("button", { name: "Resize imported PDF annotation resize-w" })).toBe(west);
    rerender(box(25, false));
    expect(screen.queryByRole("button", { name: "Resize imported PDF annotation resize-w" })).toBeNull();
  });

  it.each(["keyboard", "toolbar"])("hides a selected imported annotation through the %s and persists it", async (source) => {
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "note-1",
          box: {
            leftPct: 0.05,
            topPct: 0.06,
            widthPct: 0.15,
            heightPct: 0.1,
          },
          rotationDeg: 0,
          hidden: true,
          revision: 1,
          updatedAt: "2026-07-15T18:00:00.000Z",
        },
      ],
    });
    renderEditable(<StatefulEditableOverlay />);

    if (source === "keyboard") {
      fireEvent.keyDown(window, { key: "Delete" });
    } else {
      // The words' own paint can't be changed, but the note can be copied.
      expect(screen.getByRole("button", { name: "Duplicate" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Line" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    }

    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    expect(mocks.commit.mock.calls[0]?.[0].edits[0]).toMatchObject({
      sourceId: "note-1",
      hidden: true,
      expectedRevision: 0,
    });
    expect(
      screen.queryByRole("button", {
        name: "Select imported PDF annotation: Panel note",
      }),
    ).toBeNull();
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
    renderEditable(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={2}
        pageKey={`${FLOOR_ID}:0`}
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
    renderEditable(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey={`${FLOOR_ID}:0`}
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

  it("keeps resized hydrated path geometry in immutable source coordinates", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={300}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({
            id: "resized-ink-1",
            subtype: "Ink",
            width: 200,
            height: 100,
            sourceBox: { left: 10, top: 12, width: 100, height: 50 },
            editRevision: 2,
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
    expect(hitRegion.getAttribute("viewBox")).toBe("0 0 100 50");
    expect(hitRegion.getAttribute("data-pdf-imported-annotation-points")).toBe(
      "0.1,0.1 0.9,0.5",
    );
  });

  it("paints no-appearance ink in the separately controlled visual layer", () => {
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

    const visual = document.querySelector(
      "[data-pdf-imported-annotation-visual]",
    );
    expect(visual).toBeTruthy();
    expect(visual?.getAttribute("stroke")).toBe("#ef4444");
    const hitTarget = document.querySelector(
      "[data-pdf-imported-annotation-hit-target]",
    );
    expect(hitTarget?.getAttribute("stroke")).toBe("transparent");
    expect(hitTarget?.getAttribute("pointer-events")).toBe("stroke");
    expect(
      document.querySelector("button[data-pdf-imported-annotation-id='ink-1']"),
    ).toBeNull();
  });

  it("adopts a source-id appearance canvas without baking it into page rasters", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 120;
    canvas.height = 80;
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ id: "ap-source-1" })]}
        annotationAppearances={
          new Map([["ap-source-1", { canvas, rasterScale: 2 }]])
        }
        selectedAnnotationId={null}
        onSelect={vi.fn()}
        onAnnotationsChange={vi.fn()}
      />,
    );

    expect(
      document.querySelector(
        "[data-pdf-imported-annotation-appearance-id='ap-source-1'] canvas",
      ),
    ).toBe(canvas);
  });

  it("fails closed for controlled annotations without a supported appearance", () => {
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[annotation({ id: "unsupported-1" })]}
        unsupportedAppearanceIds={new Set(["unsupported-1"])}
        selectedAnnotationId={null}
        onSelect={vi.fn()}
        onAnnotationsChange={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", {
        name: "Select imported PDF annotation: Panel note",
      }).style.pointerEvents,
    ).toBe("none");
  });

  it("shows a place marked for redaction, with or without a picture in the file, and lets you pick it", async () => {
    const page = editablePdfPageFixture();
    page.pdfPage.getAnnotations = vi.fn(async () => [
      { id: "waiting", rect: [10, 20, 90, 40], subtype: "Redact" },
    ]);
    const { container } = renderEditable(<LoadedEditableOverlay pdfPage={page.pdfPage} />);
    await waitFor(() => expect(container.querySelector("[data-waiting-redaction]")).not.toBeNull());
    fireEvent.click(screen.getByText("Load appearances"));
    expect((container.querySelector("[data-waiting-redaction]") as HTMLElement).style.border).toContain("solid");
    expect(container.querySelector('[data-pdf-imported-annotation-id="waiting"]')).not.toBeNull();
    expect(screen.getByTestId("appearance-width").textContent).toBe("none");
  });

  it("removes hidden source appearances instead of leaving stale pixels", () => {
    const canvas = document.createElement("canvas");
    render(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey="floor-1:0"
        activeTool="select"
        annotations={[
          annotation({ id: "hidden-source-1", hidden: true }),
        ]}
        annotationAppearances={
          new Map([["hidden-source-1", { canvas, rasterScale: 2 }]])
        }
        selectedAnnotationId={null}
        onSelect={vi.fn()}
        onAnnotationsChange={vi.fn()}
      />,
    );

    expect(
      document.querySelector(
        "[data-pdf-imported-annotation-appearance-id='hidden-source-1']",
      ),
    ).toBeNull();
  });

  it("a still finger held on a PDF's own rectangle opens its menu, as a right click does (iOS sends no contextmenu)", () => {
    vi.useFakeTimers();
    const capture = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = vi.fn();
    try {
      renderEditable(
        <PdfImportedAnnotationOverlay
          width={200}
          height={200}
          userScale={1}
          pageKey={`${FLOOR_ID}:0`}
          activeTool="select"
          annotations={[annotation({ id: "box-1", subtype: "Square", label: "Box" })]}
          selectedAnnotationId={null}
          onAnnotationsChange={vi.fn()}
        />,
      );
      const shape = document.querySelector('[data-pdf-imported-annotation-id="box-1"]')!;
      fireEvent.pointerDown(shape, { pointerType: "touch", pointerId: 7, clientX: 30, clientY: 30, isPrimary: true, button: 0 });
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(screen.getByRole("menu", { name: "Annotation actions" })).toBeTruthy();
    } finally {
      Element.prototype.setPointerCapture = capture;
      vi.useRealTimers();
    }
  });

  it("a finger's tap picks a PDF highlight, which can't be dragged; a slide does not", () => {
    const onSelectionChange = vi.fn();
    renderEditable(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey={PAGE_KEY}
        activeTool="select"
        annotations={[annotation({ id: "words-1", subtype: "Highlight" })]}
        selectedAnnotationIds={new Set<string>()}
        onSelectionChange={onSelectionChange}
        onAnnotationsChange={vi.fn()}
      />,
    );
    const mark = document.querySelector('[data-pdf-imported-annotation-id="words-1"]')!;
    const finger = { pointerType: "touch", pointerId: 7, isPrimary: true, button: 0, clientX: 20 };
    fireEvent.pointerDown(mark, { ...finger, clientY: 20 });
    fireEvent.pointerUp(mark, { ...finger, clientY: 60 });
    expect(onSelectionChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(mark, { ...finger, clientY: 20 });
    fireEvent.pointerUp(mark, { ...finger, clientY: 22 });
    expect([...onSelectionChange.mock.lastCall![0]]).toEqual(["words-1"]);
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

  it("adds or removes an imported shape exactly once per Shift-click", () => {
    function Group() {
      const [ids, setIds] = useState(["8R"]);
      return <PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
        pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={[
          annotation({ id: "8R", label: "First", subtype: "Square" }),
          annotation({ id: "9R", label: "Second", subtype: "Circle", left: 70 }),
        ]}
        selectedAnnotationIds={new Set(ids)} onSelectionChange={setIds}
        onAnnotationsChange={vi.fn()} />;
    }
    renderEditable(<Group />);
    const target = screen.getByRole("button", { name: "Select imported PDF annotation: Second" });
    for (const selected of ["true", "false"]) {
      fireEvent.pointerDown(target, { pointerId: 1, shiftKey: true });
      fireEvent.pointerUp(target, { pointerId: 1, shiftKey: true });
      fireEvent.click(target, { shiftKey: true });
      expect(target.getAttribute("data-pdf-imported-annotation-selected")).toBe(selected);
      expect(screen.getByRole("button", { name: "Select imported PDF annotation: First" })
        .getAttribute("data-pdf-imported-annotation-selected")).toBe("true");
    }
  });

  it.each(["hidden", "unsupported"])("does not duplicate an invisible %s selection", (reason) => {
    renderEditable(<PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
      pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={[
        annotation({ id: "8R", subtype: "Square", hidden: reason === "hidden" }),
      ]} selectedAnnotationId="8R" unsupportedAppearanceIds={reason === "unsupported" ? new Set(["8R"]) : undefined}
      onAnnotationsChange={vi.fn()} />);
    expect(fireEvent.keyDown(window, { key: "d", ctrlKey: true })).toBe(true);
    expect(mocks.commit).not.toHaveBeenCalled();
  });

  it.each(["v", "Delete"])("ignores %s on the preloaded sheet outside the viewer", (key) => {
    const { container } = renderEditable(<div data-testid="viewer-viewport">
      <PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
        pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={[
          annotation({ id: "8R", subtype: "Square" }),
        ]} selectedAnnotationId="8R" onAnnotationsChange={vi.fn()} />
    </div>);
    const viewport = container.querySelector('[data-testid="viewer-viewport"]')!;
    const layer = container.querySelector("[data-pdf-imported-annotation-layer]")!;
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 300, 200, 300));
    const page = vi.spyOn(layer, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 350, 200, 200));
    expect(fireEvent.keyDown(window, { key: "c", ctrlKey: true })).toBe(false);
    // The old page still occupies window coordinates, but the viewer clips it.
    page.mockReturnValue(new DOMRect(0, 50, 200, 200));
    expect(fireEvent.keyDown(window, { key, ctrlKey: key === "v" })).toBe(true);
    expect(mocks.commit).not.toHaveBeenCalled();
  });

  it("shows the PDF scope before cutting or copying an imported PDF shape", async () => {
    renderEditable(<PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
      pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={[annotation({ id: "8R", subtype: "Square" })]}
      selectedAnnotationId="8R" onAnnotationsChange={vi.fn()} />);
    fireEvent.click(document.querySelector<HTMLButtonElement>('[aria-label="More"]')!);
    expect(await screen.findByText("Paste on any page of this PDF.")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /^Copy/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /^Cut/ })).toBeTruthy();
  });

  it("stops a paste on an unloaded page even while the source is visible, and allows return to the original page", async () => {
    function Sheets({ active }: { active: number }) {
      const viewport = useRef<HTMLDivElement | null>(null);
      const { notice } = useImportedPaste(WALKTHROUGH_ID, true, true, viewport);
      return (
        <div ref={viewport} data-testid="viewer-viewport" data-active-page-key={`${FLOOR_ID}:${active}`}>
          <input aria-label="Title" />
          {notice && <span role="status">{notice}</span>}
          <PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
            pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={[annotation({ id: "8R", subtype: "Square" })]}
            selectedAnnotationId="8R" onAnnotationsChange={vi.fn()} />
          <div data-page-key={`${FLOOR_ID}:1`} />
        </div>
      );
    }
    mocks.commit.mockImplementation(async ({ edits }) => ({
      ok: true, edits: edits.map((edit: object) => ({
        ...edit, revision: 1, updatedAt: "2026-11-19T00:00:00Z",
      })),
    }));
    const { container, rerenderEditable } = renderEditable(<Sheets active={0} />);
    const viewport = screen.getByTestId("viewer-viewport");
    const source = container.querySelector("[data-pdf-imported-annotation-layer]")!;
    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 90, 200, 300));
    vi.spyOn(source, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 200));
    expect(fireEvent.keyDown(window, { key: "c", ctrlKey: true })).toBe(false);
    expect(screen.getByText("Paste on any page of this PDF.")).toBeTruthy();
    // The keyboard hint must also work after the copy notification has faded.
    rerenderEditable(<Sheets key="reopened" active={1} />);
    const secondViewport = screen.getByTestId("viewer-viewport");
    const reloaded = container.querySelector("[data-pdf-imported-annotation-layer]")!;
    vi.spyOn(secondViewport, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 90, 200, 300));
    vi.spyOn(reloaded, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 200));
    expect(screen.queryByText("Paste on any page of this PDF.")).toBeNull();
    expect(fireEvent.keyDown(screen.getByLabelText("Title"), { key: "v", metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(window, { key: "v", metaKey: true })).toBe(false);
    expect(screen.getByText("Open a page of the same PDF to paste.")).toBeTruthy();
    expect(mocks.commit).not.toHaveBeenCalled();
    rerenderEditable(<Sheets key="reopened" active={0} />);
    const other = secondViewport.querySelector("[data-page-key]")!;
    const hovered = vi.spyOn(secondViewport, "querySelector").mockReturnValue(other);
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    expect(mocks.commit).not.toHaveBeenCalled();
    hovered.mockRestore();
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    expect(mocks.commit.mock.calls[0]?.[0]).toMatchObject({
      walkthroughId: WALKTHROUGH_ID, pageIndex: 0, assetId: ASSET_ID,
      edits: [expect.objectContaining({ copySourceId: "8R", box: expect.objectContaining({ widthPct: 0.15, heightPct: 0.1 }) })],
    });
  });

  it("pastes on the active empty sheet without writing back to the visible source", async () => {
    mocks.commit.mockImplementation(async ({ edits }) => ({
      ok: true, edits: edits.map((edit: object) => ({ ...edit, revision: 1, updatedAt: "2026-11-19T00:00:00Z" })),
    }));
    function Sheets() {
      const viewport = useRef<HTMLDivElement | null>(null);
      useImportedPaste(WALKTHROUGH_ID, true, true, viewport);
      return <div ref={viewport} data-testid="viewer-viewport" data-active-page-key={FLOOR_ID + ":1"}>
        <PdfImportedAnnotationOverlay width={200} height={400} userScale={1} pageKey={FLOOR_ID + ":0"}
          activeTool="select" annotations={[annotation({ id: "8R", subtype: "Square" })]}
          selectedAnnotationId="8R" onAnnotationsChange={vi.fn()} />
        <PdfImportedAnnotationOverlay width={600} height={300} userScale={1} pageKey={FLOOR_ID + ":1"}
          activeTool="select" annotations={[]} onAnnotationsChange={vi.fn()} />
      </div>;
    }
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 600, 400));
    try {
      renderEditable(<Sheets />);
      fireEvent.keyDown(window, { key: "c", ctrlKey: true });
      fireEvent.keyDown(window, { key: "v", ctrlKey: true });
      await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
      expect(mocks.commit.mock.calls[0]?.[0]).toMatchObject({ pageIndex: 1, edits: [{
        copySourceId: "8R", copyOrigin: { sourcePageIndex: 0, annotation: { id: "8R" } },
        box: { widthPct: 0.05, heightPct: expect.closeTo(20 / 300, 7) },
      }] });
    } finally { rect.mockRestore(); }
  });

  it.each(["document", "revision"])("does not paste or announce a clipboard from a different %s", (change) => {
    const shape = (selected: boolean) => <PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
      pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={[annotation({ id: "8R", subtype: "Square" })]}
      selectedAnnotationId={selected ? "8R" : null} onAnnotationsChange={vi.fn()} />;
    const { unmount } = renderEditable(shape(true));
    expect(fireEvent.keyDown(window, { key: "c", ctrlKey: true })).toBe(false);
    unmount();
    const other = "55555555-5555-4555-8555-555555555555";
    const walk = change === "document" ? other : WALKTHROUGH_ID;
    const asset = change === "revision" ? other : ASSET_ID;
    function Probe() {
      const { source, notice } = useImportedPaste(walk, true, true);
      return <div data-testid="clipboard">{source}{notice}</div>;
    }
    rtlRender(
      <ViewerActiveStateProvider value={{ walkthroughId: walk, isActive: true }}>
        <ImportedPdfAnnotationEditProvider walkthroughId={walk} floors={[{
          id: FLOOR_ID, active_asset_id: asset, floor_assets: [{ id: asset, source_asset_id: SOURCE_ASSET_ID }],
        }]}>
          <Probe />
          {shape(false)}
        </ImportedPdfAnnotationEditProvider>
      </ViewerActiveStateProvider>,
    );
    expect(fireEvent.keyDown(window, { key: "v", ctrlKey: true })).toBe(true);
    expect(screen.getByTestId("clipboard").textContent).toBe("");
    expect(mocks.commit).not.toHaveBeenCalled();
  });

  it("can paste after cutting the last visible shape on a sheet", async () => {
    function Sheet() {
      const [items, setItems] = useState([annotation({ id: "8R", subtype: "Square" })]);
      const [picked, setPicked] = useState<string | null>("8R");
      return <PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
        pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={items}
        selectedAnnotationId={picked} onSelect={setPicked} onAnnotationsChange={setItems} />;
    }
    mocks.commit.mockImplementation(async ({ edits }) => ({
      ok: true, edits: edits.map((edit: object) => ({
        ...edit, revision: 1, updatedAt: "2026-11-19T00:00:00Z",
      })),
    }));
    const { container } = renderEditable(<Sheet />);
    fireEvent.keyDown(window, { key: "x", ctrlKey: true });
    await waitFor(() => expect(container.querySelector("[data-pdf-imported-annotation-id]")).toBeNull());
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    await waitFor(() => expect(container.querySelector("[data-pdf-imported-annotation-id^='copy:']")).not.toBeNull());
    expect(mocks.commit.mock.calls[1]?.[0].edits[0]).toMatchObject({ copySourceId: "8R", hidden: false });
  });

  it("does not cut or duplicate an imported mark while dragging it", () => {
    renderEditable(<PdfImportedAnnotationOverlay width={200} height={200} userScale={1}
      pageKey={`${FLOOR_ID}:0`} activeTool="select" annotations={[
        annotation({ id: "8R", subtype: "Square" }),
      ]} selectedAnnotationId="8R" onAnnotationsChange={vi.fn()} />);
    const shape = screen.getByRole("button", { name: "Select imported PDF annotation: Panel note" });
    Object.defineProperty(shape, "setPointerCapture", { value: vi.fn() });
    fireEvent.pointerDown(shape, { pointerId: 3, clientX: 10, clientY: 20 });
    fireEvent.pointerMove(shape, { pointerId: 3, clientX: 20, clientY: 25 });
    for (const key of ["x", "d"]) {
      expect(fireEvent.keyDown(window, { key, ctrlKey: true })).toBe(false);
    }
    expect(mocks.commit).not.toHaveBeenCalled();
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

  it("closes Line on the first Escape and clears the picked shape on the second", async () => {
    const onSelect = vi.fn();
    renderEditable(
      <PdfImportedAnnotationOverlay
        width={200} height={200} userScale={1} pageKey={`${FLOOR_ID}:0`} activeTool="select"
        annotations={[annotation({ id: "ellipse", subtype: "Circle" })]} selectedAnnotationId="ellipse"
        onSelect={onSelect} onAnnotationsChange={vi.fn()}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Line" });
    fireEvent.click(trigger);
    const row = document.querySelector<HTMLButtonElement>('[role="dialog"][aria-label="Line"] button')!;
    expect(row).toBeTruthy();
    row.focus();
    fireEvent.keyDown(row, { key: "Escape" });
    // The closed card plays its exit, dead to clicks and keys, and then goes.
    expect(document.querySelector('[role="dialog"][aria-label="Line"]:not([data-leaving][inert])')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
    await waitFor(() => expect(document.querySelector('[role="dialog"][aria-label="Line"]')).toBeNull());
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("shows only corner handles on a small box and clears selection on Escape", () => {
    const onSelect = vi.fn();
    renderEditable(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey={`${FLOOR_ID}:0`}
        activeTool="select"
        annotations={[annotation({ id: "note-1" })]}
        selectedAnnotationId="note-1"
        onSelect={onSelect}
        onAnnotationsChange={vi.fn()}
      />,
    );

    expect(document.querySelector("[data-pdf-imported-annotation-selection-box]")).toBeTruthy();
    expect(document.querySelectorAll("[data-pdf-imported-annotation-handle]")).toHaveLength(4);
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

  describe("under Pan (KAL-987)", () => {
    function PanPage({ onPick }: { onPick: (ids: string[]) => void }) {
      const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
      return (
        <PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={PAGE_KEY} activeTool="pan"
          annotations={[annotation({ id: "a", subtype: "Square", left: 20, top: 20, width: 40, height: 20 })]}
          selectedAnnotationIds={picked}
          onSelectionChange={(ids) => { onPick(ids); setPicked(new Set(ids)); }}
          onAnnotationsChange={vi.fn()} />
      );
    }
    const mark = () => document.querySelector('[data-pdf-imported-annotation-id="a"]')!;
    const press = (to: { x: number; y: number }) => {
      const at = { pointerId: 1, button: 0, pointerType: "mouse" };
      fireEvent.pointerDown(mark(), { ...at, clientX: 30, clientY: 30 });
      fireEvent.pointerMove(window, { ...at, clientX: to.x, clientY: to.y });
      fireEvent.pointerUp(window, { ...at, clientX: to.x, clientY: to.y });
    };

    it("a click picks the mark, and a drag moves the page and picks nothing", () => {
      const onPick = vi.fn();
      renderEditable(<PanPage onPick={onPick} />);
      press({ x: 90, y: 90 });
      expect(onPick).not.toHaveBeenCalled();
      expect(mark().hasAttribute("data-pan-interactive")).toBe(false);
      press({ x: 31, y: 30 });
      expect(onPick).toHaveBeenCalledWith(["a"]);
      // Picked, it takes its own press.
      expect(mark().getAttribute("data-pan-interactive")).toBe("true");
    });

    it("a right click opens the mark's menu without picking it", () => {
      const onPick = vi.fn();
      renderEditable(<PanPage onPick={onPick} />);
      fireEvent.contextMenu(mark(), { clientX: 30, clientY: 30 });
      expect(screen.getByRole("menuitem", { name: /Duplicate/ })).toBeTruthy();
      expect(onPick).not.toHaveBeenCalled();
    });
  });

  describe("the points of a polyline (KAL-987)", () => {
    beforeEach(() => {
      // Pages and layers have no size in jsdom: the layer is 200 by 200 at the corner.
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 200));
      HTMLElement.prototype.setPointerCapture = vi.fn();
      SVGElement.prototype.setPointerCapture = vi.fn();
      mocks.commit.mockImplementation(async ({ edits }) => ({
        ok: true,
        edits: edits.map((edit: { expectedRevision: number }) => ({
          ...edit, revision: edit.expectedRevision + 1, updatedAt: "2026-12-24T00:00:00Z",
        })),
      }));
    });
    afterEach(() => vi.restoreAllMocks());

    // Its points are (20, 100), (60, 40) and (100, 100).
    function Page() {
      const [items, setItems] = useState([annotation({
        id: "12R", subtype: "PolyLine", left: 20, top: 40, width: 80, height: 60,
        geometryPaths: [[{ x: 0, y: 60 }, { x: 40, y: 0 }, { x: 80, y: 60 }]],
      })]);
      const [picked, setPicked] = useState<ReadonlySet<string>>(new Set(["12R"]));
      return <PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={PAGE_KEY}
        activeTool="select" annotations={items} selectedAnnotationIds={picked}
        onSelectionChange={(ids) => setPicked(new Set(ids))} onAnnotationsChange={setItems} />;
    }
    const mark = () => document.querySelector('[data-pdf-imported-annotation-id="12R"]')!;
    const corners = () => screen.queryAllByRole("button", { name: /^Move point/ });
    const saved = () => mocks.commit.mock.calls.at(-1)?.[0].edits[0];
    const mouse = { pointerId: 1, button: 0, pointerType: "mouse" };

    it("drags a point, and saves the points with the box round them", async () => {
      renderEditable(<Page />);
      expect(corners()).toHaveLength(3);
      const last = corners()[2]!;
      fireEvent.pointerDown(last, { ...mouse, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(last, { ...mouse, clientX: 140, clientY: 120 });
      fireEvent.pointerUp(last, { ...mouse, clientX: 140, clientY: 120 });
      await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
      expect(saved().box).toMatchObject({ leftPct: 0.1, topPct: 0.2, widthPct: 0.6, heightPct: 0.4 });
      expect(saved().style.points).toEqual([0, 0.75, 0.333333, 0, 1, 1]);
    });

    it("adds a point with + and with a double click on a side", async () => {
      renderEditable(<Page />);
      const add = screen.getByRole("button", { name: "Add point on side 1" });
      fireEvent.pointerDown(add, { ...mouse, clientX: 40, clientY: 70 });
      fireEvent.pointerUp(add, { ...mouse, clientX: 40, clientY: 70 });
      await waitFor(() => expect(corners()).toHaveLength(4));
      fireEvent.doubleClick(mark(), { clientX: 80, clientY: 70 });
      await waitFor(() => expect(corners()).toHaveLength(5));
      expect(document.querySelector('[data-focused="true"]')?.getAttribute("aria-label")).toBe("Move point 4");
      await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(2));
    });

    it("takes a point away with Alt-click, and with Delete on the picked one, and keeps the mark picked", async () => {
      renderEditable(<Page />);
      fireEvent.doubleClick(mark(), { clientX: 80, clientY: 70 });
      await waitFor(() => expect(corners()).toHaveLength(4));
      fireEvent.keyDown(window, { key: "Delete" });
      await waitFor(() => expect(corners()).toHaveLength(3));
      fireEvent.pointerDown(corners()[1]!, { ...mouse, altKey: true, clientX: 60, clientY: 40 });
      await waitFor(() => expect(corners()).toHaveLength(2));
      // Two points are the least a polyline has.
      fireEvent.pointerDown(corners()[1]!, { ...mouse, altKey: true, clientX: 100, clientY: 100 });
      expect(corners()).toHaveLength(2);
    });

    it("lets go of the whole pick on Escape, a picked point too", () => {
      const picks: unknown[] = [];
      const listen = (event: Event) => picks.push((event as CustomEvent).detail.annotationIds);
      window.addEventListener("walkthrough.pdfAnnotations.selection.changed", listen);
      renderEditable(<Page />);
      fireEvent.pointerDown(corners()[1]!, { ...mouse, clientX: 60, clientY: 40 });
      fireEvent.pointerUp(corners()[1]!, { ...mouse, clientX: 60, clientY: 40 });
      expect(document.querySelector('[data-focused="true"]')).toBeTruthy();
      fireEvent.keyDown(window, { key: "Escape" });
      window.removeEventListener("walkthrough.pdfAnnotations.selection.changed", listen);
      expect(picks.at(-1)).toEqual([]);
      expect(mocks.commit).not.toHaveBeenCalled();
    });

    it("offers Delete point on a corner, and shows no words on hover", () => {
      renderEditable(<Page />);
      fireEvent.contextMenu(corners()[0]!, { clientX: 20, clientY: 100 });
      expect(screen.getByRole("menuitem", { name: "Delete point" })).toBeTruthy();
      expect([mark(), ...corners()].every((element) => element.getAttribute("data-tip") === "")).toBe(true);
      expect(mark().querySelector("title")).toBeNull();
    });
  });

  it("leaves a mark the page draws to the page, and still lets you pick it", () => {
    const styled = () => document.querySelectorAll("[data-pdf-imported-annotation-styled]").length;
    const overlay = (byPage: string[]) => (
      <PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={PAGE_KEY} activeTool="select"
        annotations={[annotation({ id: "a", subtype: "Square", style: { color: "#0000ff" } })]}
        paintedByPageIds={new Set(byPage)} onAnnotationsChange={vi.fn()} />
    );
    const { rerender } = render(overlay([]));
    expect(styled()).toBe(1);
    rerender(overlay(["a"]));
    expect(styled()).toBe(0);
    expect(document.querySelector('[data-pdf-imported-annotation-id="a"]')).toBeTruthy();
  });

  describe("several picked marks act as one (KAL-987)", () => {
    const saveAll = () => mocks.commit.mockImplementation(async ({ edits }) => ({
      ok: true,
      edits: edits.map((edit: { expectedRevision: number }) => ({
        ...edit, revision: edit.expectedRevision + 1, updatedAt: "2026-12-23T00:00:00Z",
      })),
    }));
    const penPath = [[{ x: 0, y: 0 }, { x: 40, y: 20 }]];
    function Page({ first = "a", second = "b" }: { first?: string; second?: string }) {
      const [items, setItems] = useState([
        annotation({ id: first, subtype: "Square", left: 20, top: 20, width: 40, height: 20 }),
        annotation({ id: second, subtype: "Ink", left: 100, top: 60, width: 40, height: 20, geometryPaths: penPath }),
        annotation({ id: "c", subtype: "Square", left: 20, top: 150, width: 20, height: 20 }),
      ]);
      const [picked, setPicked] = useState<ReadonlySet<string>>(new Set([first, second]));
      return <PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={PAGE_KEY}
        activeTool="select" annotations={items} selectedAnnotationIds={picked}
        onSelectionChange={(ids) => setPicked(new Set(ids))} onAnnotationsChange={setItems} />;
    }
    const mark = (id: string) =>
      document.querySelector(`[data-pdf-imported-annotation-id="${id}"]`)?.parentElement as HTMLElement | undefined;
    const at = (id: string) => [mark(id)?.style.left, mark(id)?.style.top, mark(id)?.style.width];
    const hold = () => holdPick(WALKTHROUGH_ID, ["imported"], PAGE_KEY)!;

    it("shows a move before the save and saves it once", async () => {
      saveAll();
      renderEditable(<Page />);
      const held = hold();
      expect(held.box).toMatchObject({ left: 0.1, top: 0.1, right: 0.7, bottom: 0.4 });
      act(() => held.mover.preview(0.1, 0.05));
      expect(at("a")).toEqual(["40px", "30px", "40px"]);
      expect(mocks.commit).not.toHaveBeenCalled();
      act(() => held.mover.cancel());
      expect(at("a")).toEqual(["20px", "20px", "40px"]);
      act(() => hold().mover.drop(0.1, 0.05, "step"));
      expect([at("a"), at("b"), at("c")].map((spot) => spot[0])).toEqual(["40px", "120px", "20px"]);
      await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
      expect(mocks.commit.mock.calls[0]?.[0].edits.map((edit: { sourceId: string }) => edit.sourceId)).toEqual(["a", "b"]);
    });

    it("resizes them with the group frame, and refuses a step off the page", async () => {
      saveAll();
      renderEditable(<Page />);
      const page = { w: 200, h: 200 };
      const grow = (scale: number) => ({ kind: "resize", scaleX: scale, scaleY: scale, anchorX: 20, anchorY: 20 }) as const;
      const held = hold();
      expect(held.mover.previewFrame?.(grow(3), page)).toBe(false);
      act(() => void held.mover.previewFrame?.(grow(1.25), page));
      expect(at("b")).toEqual(["120px", "70px", "50px"]);
      act(() => held.mover.dropFrame?.(grow(1.25), page, "step"));
      await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
      expect(mocks.commit.mock.calls[0]?.[0].edits).toMatchObject([
        { sourceId: "a", box: { leftPct: 0.1, widthPct: 0.25 } },
        { sourceId: "b", box: { leftPct: 0.6, widthPct: 0.25 } },
      ]);
    });

    it("deletes them in one save and lets go of the pick", async () => {
      saveAll();
      renderEditable(<Page />);
      act(() => removePickedPdfMarks(WALKTHROUGH_ID, "step"));
      expect([mark("a"), mark("b")]).toEqual([undefined, undefined]);
      expect(mark("c")).toBeDefined();
      await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
      expect(mocks.commit.mock.calls[0]?.[0].edits).toMatchObject([
        { sourceId: "a", hidden: true }, { sourceId: "b", hidden: true },
      ]);
      expect(pickedOn(WALKTHROUGH_ID, "imported", PAGE_KEY).count).toBe(0);
    });

    it("restyles the shapes in one save, and shows a colour drag first", async () => {
      saveAll();
      renderEditable(<Page />);
      const line = (id: string) =>
        mark(id)?.querySelector("[data-pdf-imported-annotation-styled] path[stroke^='#']")?.getAttribute("stroke");
      act(() => restylePickedPdfMarks(WALKTHROUGH_ID, { color: "#00ff00" }));
      expect([line("a"), line("b")]).toEqual(["#00ff00", "#00ff00"]);
      act(() => restylePickedPdfMarks(WALKTHROUGH_ID, null));
      expect(line("a")).toBeUndefined();
      expect(mocks.commit).not.toHaveBeenCalled();
      act(() => restylePickedPdfMarks(WALKTHROUGH_ID, { color: "#0000ff" }, "step"));
      await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
      expect(mocks.commit.mock.calls[0]?.[0].edits).toMatchObject([
        { sourceId: "a", style: { color: "#0000ff" } }, { sourceId: "b", style: { color: "#0000ff" } },
      ]);
      expect(pickedOn(WALKTHROUGH_ID, "imported", PAGE_KEY))
        .toMatchObject({ copyable: true, paint: [{ color: "#0000ff" }, { color: "#0000ff" }] });
    });

    it("copies the shapes and picks the copies", async () => {
      saveAll();
      renderEditable(<Page first="8R" second="9R" />);
      act(() => duplicatePickedPdfMarks(WALKTHROUGH_ID, () => ({ dx: 0.05, dy: 0.1 }), "step")());
      await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
      expect(mocks.commit.mock.calls[0]?.[0].edits).toMatchObject([
        { copySourceId: "8R", expectedRevision: 0, hidden: false, box: { leftPct: 0.15, topPct: 0.2 } },
        { copySourceId: "9R", expectedRevision: 0, hidden: false, box: { leftPct: 0.55, topPct: 0.4 } },
      ]);
      const copy = document.querySelector("[data-pdf-imported-annotation-id^='copy:']");
      expect(copy?.getAttribute("data-pdf-imported-annotation-selected")).toBe("true");
      expect(pickedOn(WALKTHROUGH_ID, "imported", PAGE_KEY).count).toBe(2);
    });

    it("puts every mark back when the save fails", async () => {
      mocks.commit.mockResolvedValueOnce({ ok: false, reason: "No." });
      renderEditable(<Page />);
      act(() => hold().mover.drop(0.1, 0, "step"));
      await waitFor(() => expect(at("a")[0]).toBe("20px"));
      expect(at("b")[0]).toBe("100px");
    });

    describe("a finger's Move grip", () => {
      const { setPointerCapture, getBoundingClientRect } = Element.prototype;
      const finger = { pointerType: "touch", pointerId: 3, isPrimary: true, button: 0 };
      const moveGrip = () => screen.queryByRole("button", { name: "Move" });
      /** The mark layer draws the grip of several, beside the rotate handle of their frame. */
      function LayerGrip() {
        const { press } = usePdfPickGrip(WALKTHROUGH_ID, PAGE_KEY, (x, y) => ({ x: x / 200, y: y / 200 }));
        return <div role="button" aria-label="Move" {...press} />;
      }
      const drag = (up = true) => {
        const grip = moveGrip()!;
        fireEvent.pointerDown(grip, { ...finger, clientX: 80, clientY: 10 });
        fireEvent.pointerMove(grip, { ...finger, clientX: 100, clientY: 20 });
        if (up) fireEvent.pointerUp(grip, { ...finger, clientX: 100, clientY: 20 });
      };
      const lefts = () => [at("a"), at("b"), at("c")].map((spot) => spot[0]);
      beforeEach(() => {
        Element.prototype.setPointerCapture = vi.fn();
        Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
        document.documentElement.setAttribute("data-input-kind", "touch");
      });
      afterEach(() => {
        document.documentElement.removeAttribute("data-input-kind");
        Object.assign(Element.prototype, { setPointerCapture, getBoundingClientRect });
      });

      it("is the mark layer's for several, and carries them all", async () => {
        saveAll();
        renderEditable(<Page />);
        expect(moveGrip()).toBeNull();
        cleanup();
        renderEditable(<><Page /><LayerGrip /></>);
        drag();
        expect(lefts()).toEqual(["40px", "120px", "20px"]);
        await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
      });

      it("puts them back on Escape and keeps them picked", () => {
        renderEditable(<><Page /><LayerGrip /></>);
        drag(false);
        expect(lefts()[0]).toBe("40px");
        fireEvent.keyDown(window, { key: "Escape" });
        expect(lefts()).toEqual(["20px", "100px", "20px"]);
        expect(pickedOn(WALKTHROUGH_ID, "imported", PAGE_KEY).count).toBe(2);
        expect(mocks.commit).not.toHaveBeenCalled();
      });

      it("stands beside the rotate handle of one mark, level with it", () => {
        renderEditable(<PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={PAGE_KEY}
          activeTool="select" selectedAnnotationIds={new Set(["a"])} onAnnotationsChange={vi.fn()}
          annotations={[annotation({ id: "a", subtype: "Square", left: 20, top: 20, width: 40, height: 40 })]} />);
        const turn = screen.getByRole("button", { name: "Rotate imported PDF annotation" }).style;
        const middle = (style: CSSStyleDeclaration) => [
          Number.parseFloat(style.left) + Number.parseFloat(style.width) / 2,
          Number.parseFloat(style.top) + Number.parseFloat(style.height) / 2,
        ];
        const [turnX, turnY] = middle(turn);
        expect(middle(moveGrip()!.style)).toEqual([turnX! + 40, turnY]);
        cleanup();
        document.documentElement.removeAttribute("data-input-kind");
        renderEditable(<Page />);
        expect(moveGrip()).toBeNull();
      });
    });

    it("Escape drops the pick", () => {
      renderEditable(<Page />);
      fireEvent.keyDown(window, { key: "Escape" });
      expect(pickedOn(WALKTHROUGH_ID, "imported", PAGE_KEY).count).toBe(0);
    });
  });

  it("reflects marquee-driven multi-selection events for imported PDF annotations", () => {
    const onSelectionChange = vi.fn();
    const selectedAnnotationIds = new Set(["ink-1", "polyline-1"]);
    renderEditable(
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey={`${FLOOR_ID}:0`}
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

    // The mark layer draws one frame round several picked marks.
    expect(document.querySelectorAll("[data-pdf-imported-annotation-selected='true']")).toHaveLength(2);
    expect(document.querySelectorAll("[data-pdf-imported-annotation-selection-box]")).toHaveLength(0);
    expect(pickedOn(WALKTHROUGH_ID, "imported", PAGE_KEY).count).toBe(2);

    window.dispatchEvent(
      new CustomEvent("walkthrough.pdfAnnotations.selection.changed", {
        detail: {
          walkthroughId: WALKTHROUGH_ID,
          annotationIds: ["other-page"],
          pageKey: `${FLOOR_ID}:1`,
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
          value={{ walkthroughId: "walk-a", isActive: activeViewerId === "walk-a" }}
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
          value={{ walkthroughId: "walk-b", isActive: activeViewerId === "walk-b" }}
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

    const viewer = () => (
      <PdfImportedAnnotationOverlay
        width={200}
        height={200}
        userScale={1}
        pageKey={`${FLOOR_ID}:0`}
        activeTool="select"
        annotations={[annotation({ id: "annotation-a" })]}
        selectedAnnotationId="annotation-a"
        onSelect={onSelect}
        onAnnotationsChange={onAnnotationsChange}
      />
    );

    const { rerenderEditable } = renderEditable(viewer());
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

    rerenderEditable(viewer(), false);
    const hiddenHitTarget = screen.getByRole("button", {
      name: "Select imported PDF annotation: Panel note",
    });
    expect(hiddenHitTarget.style.pointerEvents).toBe("none");
    expect(
      document.querySelector("[data-pdf-imported-annotation-selection-box]"),
    ).toBeNull();
    expect(onAnnotationsChange).toHaveBeenCalledTimes(2);
    expect(onAnnotationsChange.mock.calls[1]?.[0][0]).toMatchObject({
      id: "annotation-a",
      left: 10,
      top: 12,
    });

    fireEvent.pointerMove(hiddenHitTarget, {
      pointerId: 7,
      clientX: 40,
      clientY: 40,
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(2);
    fireEvent.click(hiddenHitTarget);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(events).toHaveLength(0);

    rerenderEditable(viewer(), true);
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
        walkthroughId: WALKTHROUGH_ID,
        annotationIds: [],
        pageKey: `${FLOOR_ID}:0`,
      },
      {
        walkthroughId: WALKTHROUGH_ID,
        annotationIds: ["annotation-a"],
        pageKey: `${FLOOR_ID}:0`,
        subtype: "FreeText",
      },
      {
        walkthroughId: WALKTHROUGH_ID,
        annotationIds: [],
        pageKey: `${FLOOR_ID}:0`,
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
});
