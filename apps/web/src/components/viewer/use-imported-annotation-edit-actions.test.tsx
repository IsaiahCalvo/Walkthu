// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import type { PersistedImportedPdfAnnotationEdit } from "@/lib/imported-pdf-annotation-edit-contract";
import type { ImportedPdfAnnotationEditPageScope } from "./pdf-imported-annotation-overlay-edit-context";
import { applyImportedPdfAnnotationEdit } from "./pdf-imported-annotation-edits";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";

const mocks = vi.hoisted(() => ({ commit: vi.fn() }));
vi.mock("@/app/actions/imported-pdf-annotation-actions", () => ({
  commitImportedPdfAnnotationEditsAction: mocks.commit,
}));

import { useImportedAnnotationEditActions } from "./use-imported-annotation-edit-actions";

const scope: ImportedPdfAnnotationEditPageScope = {
  walkthroughId: "11111111-1111-4111-8111-111111111111",
  floorId: "22222222-2222-4222-8222-222222222222",
  assetId: "33333333-3333-4333-8333-333333333333",
  sourceAssetId: "44444444-4444-4444-8444-444444444444",
  pageIndex: 2,
  initialEdits: [],
};

function annotation(
  overrides: Partial<PdfImportedAnnotation> = {},
): PdfImportedAnnotation {
  return {
    id: "ink-1",
    subtype: "Ink",
    label: "Ink mark",
    contents: "Ink mark",
    left: 10,
    top: 20,
    width: 30,
    height: 40,
    rotation: 0,
    sourceBox: { left: 10, top: 20, width: 30, height: 40 },
    editRevision: 0,
    originalRect: [10, 20, 40, 60],
    metadata: {},
    ...overrides,
  };
}

function Harness({
  rollbackAnnotation = vi.fn(),
  applyPersistedEdits = vi.fn(),
  scopeValue = scope,
  label = "Commit",
  pageWidth = 100,
  pageHeight = 200,
  beforeAnnotation = annotation(),
  afterAnnotation = annotation({ left: 20 }),
  batch,
}: {
  rollbackAnnotation?: (annotation: PdfImportedAnnotation) => void;
  applyPersistedEdits?: (
    edits: readonly PersistedImportedPdfAnnotationEdit[],
  ) => void;
  scopeValue?: ImportedPdfAnnotationEditPageScope;
  label?: string;
  pageWidth?: number;
  pageHeight?: number;
  beforeAnnotation?: PdfImportedAnnotation;
  afterAnnotation?: PdfImportedAnnotation;
  batch?:{before:PdfImportedAnnotation;after:PdfImportedAnnotation}[];
}) {
  const actions = useImportedAnnotationEditActions({
    scope: scopeValue,
    pageWidth,
    pageHeight,
    rollbackAnnotation,
    applyPersistedEdits,
  });
  return (
    <div>
      <output>{actions.status}</output>
      <span data-testid="message">{actions.message}</span>
      <span data-testid="can-retry">{String(actions.canRetry)}</span>
      <button
        type="button"
        onClick={() =>
          void (batch ? actions.commitEdits(batch) : actions.commitEdit({
            before: beforeAnnotation,
            after: afterAnnotation,
          }))
        }
      >
        {label}
      </button>
      <button type="button" onClick={() => void actions.retry()}>
        Retry
      </button>
    </div>
  );
}

describe("useImportedAnnotationEditActions", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("saves a selected imported group in one mutation and rolls all members back on failure", async()=>{
    const rollback=vi.fn();
    mocks.commit.mockResolvedValueOnce({ok:false,reason:"Could not save"});
    const before=[annotation(),annotation({id:"ink-2",left:50})];
    render(<ViewerModeProvider value={{mode:"edit"}}><ViewerActiveStateProvider value={{isActive:true,walkthroughId:scope.walkthroughId}}><Harness rollbackAnnotation={rollback} batch={before.map(mark=>({before:mark,after:{...mark,left:mark.left+5}}))}/></ViewerActiveStateProvider></ViewerModeProvider>);
    fireEvent.click(screen.getByRole("button",{name:"Commit"}));
    await waitFor(()=>expect(rollback).toHaveBeenCalledTimes(2));
    expect(mocks.commit).toHaveBeenCalledTimes(1);
    expect(mocks.commit.mock.calls[0]![0].edits.map((edit:{sourceId:string})=>edit.sourceId)).toEqual(["ink-1","ink-2"]);
    expect(rollback).toHaveBeenNthCalledWith(1,before[0]);expect(rollback).toHaveBeenNthCalledWith(2,before[1]);
  });

  it("commits the exact source scope and accepts the authoritative row", async () => {
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "ink-1",
          box: {
            leftPct: 0.2,
            topPct: 0.1,
            widthPct: 0.3,
            heightPct: 0.2,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-15T12:00:00.000Z",
        },
      ],
    });
    render(
      <ViewerModeProvider value={{ mode: "edit" }}>
        <ViewerActiveStateProvider
          value={{ walkthroughId: scope.walkthroughId, isActive: true }}
        >
          <Harness />
        </ViewerActiveStateProvider>
      </ViewerModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Commit" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("saved"));
    expect(mocks.commit).toHaveBeenCalledWith({
      walkthroughId: scope.walkthroughId,
      floorId: scope.floorId,
      assetId: scope.assetId,
      sourceAssetId: scope.sourceAssetId,
      pageIndex: 2,
      mutationId: expect.any(String),
      edits: [
        {
          sourceId: "ink-1",
          box: {
            leftPct: 0.2,
            topPct: 0.1,
            widthPct: 0.3,
            heightPct: 0.2,
          },
          rotationDeg: 0,
          hidden: false,
          expectedRevision: 0,
        },
      ],
    });
  });

  it("rolls back transient failure and retries with the same mutation id", async () => {
    const rollbackAnnotation = vi.fn();
    const applyPersistedEdits = vi.fn();
    mocks.commit
      .mockResolvedValueOnce({
        ok: false,
        reason: "Could not save imported PDF edits. Try again.",
      })
      .mockResolvedValueOnce({
        ok: true,
        idempotent: true,
        edits: [
          {
            sourceId: "ink-1",
            box: {
              leftPct: 0.2,
              topPct: 0.1,
              widthPct: 0.3,
              heightPct: 0.2,
            },
            rotationDeg: 0,
            hidden: false,
            revision: 1,
            updatedAt: "2026-07-15T12:00:00.000Z",
          },
        ],
      });
    render(
      <ViewerModeProvider value={{ mode: "edit" }}>
        <ViewerActiveStateProvider
          value={{ walkthroughId: scope.walkthroughId, isActive: true }}
        >
          <Harness
            rollbackAnnotation={rollbackAnnotation}
            applyPersistedEdits={applyPersistedEdits}
          />
        </ViewerActiveStateProvider>
      </ViewerModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Commit" }));
    fireEvent.click(screen.getByRole("button", { name: "Commit" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("error"));
    expect(mocks.commit).toHaveBeenCalledTimes(1);
    expect(rollbackAnnotation).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("message").textContent).toContain("Try again");
    const mutationId = mocks.commit.mock.calls[0]?.[0].mutationId;

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("saved"));
    expect(mocks.commit.mock.calls[1]?.[0].mutationId).toBe(mutationId);
    expect(applyPersistedEdits).toHaveBeenCalledTimes(1);
  });

  it("applies authoritative conflict state and disables stale retry", async () => {
    const rollbackAnnotation = vi.fn();
    const applyPersistedEdits = vi.fn();
    const currentEdit = {
      sourceId: "ink-1",
      box: {
        leftPct: 0.4,
        topPct: 0.1,
        widthPct: 0.3,
        heightPct: 0.2,
      },
      rotationDeg: 0,
      hidden: false,
      revision: 2,
      updatedAt: "2026-07-15T12:01:00.000Z",
    };
    mocks.commit.mockResolvedValueOnce({
      ok: false,
      conflict: true,
      reason: "Imported PDF annotations changed. Try again.",
      currentEdits: [
        {
          sourceId: "ink-1",
          present: true,
          revision: 2,
          edit: currentEdit,
        },
      ],
    });
    render(
      <ViewerModeProvider value={{ mode: "edit" }}>
        <ViewerActiveStateProvider
          value={{ walkthroughId: scope.walkthroughId, isActive: true }}
        >
          <Harness
            rollbackAnnotation={rollbackAnnotation}
            applyPersistedEdits={applyPersistedEdits}
          />
        </ViewerActiveStateProvider>
      </ViewerModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Commit" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("error"));
    expect(applyPersistedEdits).toHaveBeenCalledWith([currentEdit]);
    expect(rollbackAnnotation).not.toHaveBeenCalled();
    expect(screen.getByTestId("can-retry").textContent).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mocks.commit).toHaveBeenCalledTimes(1);
  });

  it("isolates edits to the exact active viewer scope", async () => {
    const otherScope: ImportedPdfAnnotationEditPageScope = {
      ...scope,
      walkthroughId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      floorId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      assetId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      sourceAssetId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    };
    const rollbackInactive = vi.fn();
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "ink-1",
          box: {
            leftPct: 0.2,
            topPct: 0.1,
            widthPct: 0.3,
            heightPct: 0.2,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-15T12:00:00.000Z",
        },
      ],
    });
    render(
      <ViewerModeProvider value={{ mode: "edit" }}>
        <ViewerActiveStateProvider
          value={{ walkthroughId: scope.walkthroughId, isActive: true }}
        >
          <Harness label="Commit active" />
        </ViewerActiveStateProvider>
        <ViewerActiveStateProvider
          value={{ walkthroughId: otherScope.walkthroughId, isActive: false }}
        >
          <Harness
            scopeValue={otherScope}
            label="Commit inactive"
            rollbackAnnotation={rollbackInactive}
          />
        </ViewerActiveStateProvider>
      </ViewerModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Commit inactive" }));
    fireEvent.click(screen.getByRole("button", { name: "Commit active" }));

    await waitFor(() => expect(mocks.commit).toHaveBeenCalledTimes(1));
    expect(mocks.commit.mock.calls[0]?.[0]).toMatchObject({
      walkthroughId: scope.walkthroughId,
      floorId: scope.floorId,
      assetId: scope.assetId,
      sourceAssetId: scope.sourceAssetId,
    });
    expect(rollbackInactive).toHaveBeenCalledTimes(1);
  });

  it("confirms and hydrates page-aware rotated geometry without shifting", async () => {
    const before = annotation({
      left: 10,
      top: 30,
      width: 20,
      height: 40,
      rotation: 90,
    });
    const authoritative = {
      sourceId: "ink-1",
      box: {
        leftPct: 0.05,
        topPct: 0.3,
        widthPct: 0.1,
        heightPct: 0.4,
      },
      rotationDeg: 90,
      hidden: false,
      revision: 1,
      updatedAt: "2026-07-15T12:02:00.000Z",
    };
    let hydrated: PdfImportedAnnotation | null = null;
    const applyPersistedEdits = vi.fn(
      (edits: readonly PersistedImportedPdfAnnotationEdit[]) => {
        hydrated = applyImportedPdfAnnotationEdit(
          before,
          edits[0]!,
          200,
          100,
        );
      },
    );
    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [authoritative],
    });
    render(
      <ViewerModeProvider value={{ mode: "edit" }}>
        <ViewerActiveStateProvider
          value={{ walkthroughId: scope.walkthroughId, isActive: true }}
        >
          <Harness
            pageWidth={200}
            pageHeight={100}
            beforeAnnotation={before}
            afterAnnotation={before}
            applyPersistedEdits={applyPersistedEdits}
          />
        </ViewerActiveStateProvider>
      </ViewerModeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Commit" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("saved"));
    expect(mocks.commit.mock.calls[0]?.[0].edits[0]).toEqual({
      sourceId: "ink-1",
      box: authoritative.box,
      rotationDeg: 90,
      hidden: false,
      expectedRevision: 0,
    });
    expect(hydrated).toMatchObject({
      left: 10,
      top: 30,
      width: 20,
      height: 40,
      rotation: 90,
      editRevision: 1,
    });
  });
});
