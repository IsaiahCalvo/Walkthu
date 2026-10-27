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
  type ComponentProps,
  type ReactElement,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {addWalkthroughEventListener} from "@/lib/walkthrough-events";
import { PdfImportedAnnotationOverlay } from "./pdf-imported-annotation-overlay";
import { ImportedPdfAnnotationEditProvider } from "./pdf-imported-annotation-overlay-edit-context";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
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
    <><span data-testid="stateful-revision">{annotations[0]?.editRevision}</span><span data-testid="stateful-hidden">{String(annotations[0]?.hidden)}</span><PdfImportedAnnotationOverlay
      width={200}
      height={200}
      userScale={1}
      pageKey={`${FLOOR_ID}:0`}
      activeTool="select"
      annotations={annotations}
      selectedAnnotationId={selected ? "note-1" : null}
      onAnnotationsChange={setAnnotations}
    /></>
  );
}

afterEach(cleanup);
it.each(['pan','text-select'] as const)('allows imported marks to be picked under %s',activeTool=>{
 const onSelect=vi.fn();
 renderEditable(<PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={`${FLOOR_ID}:0`} activeTool={activeTool} annotations={[annotation()]} onSelect={onSelect} onAnnotationsChange={vi.fn()}/>);
 const hit=screen.getByRole('button',{name:'Select imported PDF annotation: Panel note'});
 expect(hit.style.pointerEvents).toBe('auto');
 fireEvent.click(hit);expect(onSelect).toHaveBeenCalledWith('annotation-1');
});

it.each(['Highlight','Underline','StrikeOut','Squiggly','Link'])('leaves PDF text drags through an imported %s in Text Select',subtype=>{
 renderEditable(<PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={`${FLOOR_ID}:0`} activeTool="text-select" annotations={[annotation({subtype})]} onSelect={vi.fn()} onAnnotationsChange={vi.fn()}/>);
 expect(screen.getByRole('button',{name:'Select imported PDF annotation: Panel note'}).style.pointerEvents).toBe('none');
});

it('keeps redaction hit behavior in Text Select',()=>{
 renderEditable(<PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={`${FLOOR_ID}:0`} activeTool="text-select" annotations={[annotation({subtype:'Redact'})]} onSelect={vi.fn()} onAnnotationsChange={vi.fn()}/>);
 expect(screen.getByRole('button',{name:'Select imported PDF annotation: Panel note'}).style.pointerEvents).toBe('auto');
});

function MultiAnnotationEditableOverlay() {
  const [selectedIds,setSelectedIds]=useState(new Set(["dragged-1","keyboard-primary"]));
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
      selectedAnnotationIds={selectedIds}
      onSelectionChange={ids=>setSelectedIds(new Set(ids))}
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
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => {
    cleanup();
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
      expect(screen.getByRole("status").textContent).toContain("saved"),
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

    fireEvent.keyDown(window, { key: "ArrowRight" });
    await waitFor(() => {
      expect(mocks.commit).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("loaded-revision").textContent).toBe("1");
      expect(
        document.querySelector(
          "[data-pdf-imported-annotation-save-status='saved']",
        ),
      ).not.toBeNull();
    });
    fireEvent.keyDown(window, { key: "ArrowRight" });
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

  it("moves every imported selection member in one keyboard batch", async () => {
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [
        {sourceId:"array-first",box:{leftPct:.055,topPct:.06,widthPct:.15,heightPct:.1},rotationDeg:0,hidden:false,revision:1,updatedAt:"2026-07-15T20:00:00.000Z"},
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

    fireEvent.keyDown(window, { key: "ArrowRight" });

    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector("[data-pdf-imported-annotation-save-status='saved']")).not.toBeNull());
    expect(mocks.commit.mock.calls[0]?.[0].edits).toHaveLength(2);
    expect(mocks.commit.mock.calls[0]?.[0].edits[1]).toMatchObject({
      sourceId: "primary-2",
      expectedRevision: 0,
      box: { leftPct: 0.105 },
    });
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

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    });

    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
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

  it("drops queued keyboard edits when the page unmounts during a save", async () => {
    let resolveFirst!: (value: unknown) => void;
    const firstSave = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    mocks.commit.mockReturnValueOnce(firstSave);
    const { unmount } = renderEditable(<StatefulEditableOverlay />);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    });
    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    expect(mocks.commit.mock.calls[0]?.[0].edits[0]).toMatchObject({expectedRevision:0,box:{leftPct:0.055}});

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

  it("applies Shift-click once across pointerdown and click, so an imported group can be selected",()=>{
    renderEditable(<MultiAnnotationEditableOverlay/>);
    const target=screen.getByRole("button",{name:"Select imported PDF annotation: Dragged annotation"});
    fireEvent.pointerDown(target,{pointerId:19,shiftKey:true,button:0});
    fireEvent.click(target,{shiftKey:true});
    expect(target.getAttribute("data-pdf-imported-annotation-selected")).toBe("false");
    fireEvent.pointerDown(target,{pointerId:20,shiftKey:true,button:0});
    fireEvent.click(target,{shiftKey:true});
    expect(target.getAttribute("data-pdf-imported-annotation-selected")).toBe("true");
    expect(screen.getByRole("button",{name:"Select imported PDF annotation: Keyboard primary"}).getAttribute("data-pdf-imported-annotation-selected")).toBe("true");
    expect(mocks.commit).not.toHaveBeenCalled();
  });

  it("moves a selected imported group together and blocks keyboard edits during its drag", async () => {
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
        {sourceId:"keyboard-primary",box:{leftPct:.35,topPct:.11,widthPct:.15,heightPct:.1},rotationDeg:0,hidden:false,revision:1,updatedAt:"2026-07-15T20:05:00.000Z"},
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
    fireEvent.keyDown(window, { key: "ArrowRight" });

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
    expect(mocks.commit.mock.calls[0]?.[0].edits).toHaveLength(2);
    expect(mocks.commit.mock.calls[0]?.[0].edits[1]).toMatchObject({sourceId:"keyboard-primary",box:{leftPct:.35,topPct:.11}});
    await waitFor(()=>expect(screen.getByRole("status").textContent).toContain("saved"));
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
    fireEvent.keyDown(window, { key: "ArrowRight" });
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

  it("hides a selected imported annotation on Delete and persists it", async () => {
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

    fireEvent.keyDown(window, { key: "Delete" });

    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    expect(mocks.commit.mock.calls[0]?.[0].edits[0]).toMatchObject({
      sourceId: "note-1",
      hidden: true,
      expectedRevision: 0,
    });
    await waitFor(() => expect(screen.getByTestId("stateful-revision").textContent).toBe("1"));
    expect(screen.getByTestId("stateful-hidden").textContent).toBe("true");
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

  it("clears native picks only when a new imported mark replaces the selection",()=>{
    const picked=vi.fn();const remove=addWalkthroughEventListener("walkthrough.annotations.selection.changed",event=>picked(event.detail));
    const props={width:200,height:200,userScale:1,pageKey:"floor-1:0",activeTool:"select" as const,annotations:[annotation({id:"note-1",subtype:"Stamp"})],onSelect:vi.fn(),onAnnotationsChange:vi.fn()};
    try{
      const view=render(<PdfImportedAnnotationOverlay {...props} selectedAnnotationId={null}/>);
      fireEvent.click(screen.getByRole("button",{name:"Select imported PDF annotation: Panel note"}));
      expect(picked).toHaveBeenCalledWith(expect.objectContaining({walkthroughId:"walkthrough-1",annotationIds:[]}));
      picked.mockClear();view.rerender(<PdfImportedAnnotationOverlay {...props} selectedAnnotationId="note-1"/>);
      fireEvent.click(screen.getByRole("button",{name:"Select imported PDF annotation: Panel note"}));
      expect(picked).not.toHaveBeenCalled();
    }finally{remove();}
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

    expect(
      document.querySelectorAll("[data-pdf-imported-annotation-selection-box]"),
    ).toHaveLength(1);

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

import {selectedMarkHosts} from './selection/selected-mark-host';
describe('shared imported resize owner',()=>{
 afterEach(()=>{cleanup();vi.restoreAllMocks();});
 it('captures an external rotated corner in the imported layer and handles its full pointer sequence',async()=>{
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:200,height:200,right:200,bottom:200,x:0,y:0,toJSON:()=>({})});
  const change=vi.fn();mocks.commit.mockImplementation(async input=>({ok:true,idempotent:false,edits:input.edits.map(({expectedRevision,...edit}:{expectedRevision:number})=>({...edit,revision:expectedRevision+1,updatedAt:'2026-10-25T00:00:00Z'}))}));
  renderEditable(<><button onPointerDown={event=>selectedMarkHosts(WALKTHROUGH_ID)[0]?.resizeImported?.(event,'br')}>External corner</button><PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={`${FLOOR_ID}:0`} activeTool='select' annotations={[annotation({id:'8R',subtype:'Square',left:80,top:80,width:40,height:20,rotation:90})]} selectedAnnotationId='8R' onAnnotationsChange={change}/></>);
  await waitFor(()=>expect(selectedMarkHosts(WALKTHROUGH_ID)).toHaveLength(1));const layer=document.querySelector('[data-pdf-imported-annotation-layer]')!,capture=vi.fn();Object.defineProperty(layer,'setPointerCapture',{value:capture});Object.defineProperty(layer,'releasePointerCapture',{value:vi.fn()});
  fireEvent.pointerDown(screen.getByRole('button',{name:'External corner'}),{pointerId:4,clientX:100,clientY:110});expect(capture).toHaveBeenCalledWith(4);fireEvent.pointerMove(layer,{pointerId:4,clientX:90,clientY:120});expect(change.mock.calls.at(-1)![0][0]).toMatchObject({width:50,height:30,rotation:90});fireEvent.pointerUp(layer,{pointerId:4,clientX:90,clientY:120});await waitFor(()=>expect(mocks.commit).toHaveBeenCalled());
 });
});

it('picks an imported mark on a short Pan release but keeps a drag with the page',()=>{
 const select=vi.fn();renderEditable(<div data-page-key={`${FLOOR_ID}:0`}><PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={`${FLOOR_ID}:0`} activeTool="pan" annotations={[annotation()]} onSelect={select} onAnnotationsChange={vi.fn()}/></div>);
 const hit=screen.getByRole('button',{name:'Select imported PDF annotation: Panel note'});
 fireEvent.pointerDown(hit,{pointerId:11,button:0,clientX:20,clientY:24});fireEvent.pointerUp(window,{pointerId:11,button:0,clientX:20,clientY:24});
 expect(select).toHaveBeenCalledWith('annotation-1');select.mockClear();
 fireEvent.pointerDown(hit,{pointerId:12,button:0,clientX:20,clientY:24});fireEvent.pointerUp(window,{pointerId:12,button:0,clientX:80,clientY:80});
 expect(select).not.toHaveBeenCalled();
});
