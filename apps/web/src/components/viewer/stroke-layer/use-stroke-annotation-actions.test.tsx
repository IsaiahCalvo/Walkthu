// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { useStrokeAnnotationActions } from "./use-stroke-annotation-actions";
import { shapeDraftStroke } from "./shape-geometry";

const mutateSavedAnnotationsAction = vi.fn();
const createAnnotationAction = vi.fn();

vi.mock("@/app/actions/annotation-actions", () => ({
  mutateSavedAnnotationsAction: (...args: unknown[]) =>
    mutateSavedAnnotationsAction(...args),
  createAnnotationAction: (...args: unknown[]) =>
    createAnnotationAction(...args),
}));

const walkthroughId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const annotationId = "11111111-1111-4111-8111-111111111111";
const secondAnnotationId = "22222222-2222-4222-8222-222222222222";
const floorId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const previous: AnnotationStroke = {
  points: [{ xPct: 0.2, yPct: 0.2 }],
  geometry: {
    type: "centerline",
    segments: [[{ xPct: 0.2, yPct: 0.2 }]],
  },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};
const next: AnnotationStroke = {
  ...previous,
  points: [{ xPct: 0.3, yPct: 0.3 }],
  geometry: {
    type: "centerline",
    segments: [[{ xPct: 0.3, yPct: 0.3 }]],
  },
};

function annotation(
  id = annotationId,
  revision: number | undefined = 5,
): AnnotationRecord {
  return {
    id,
    walkthrough_id: walkthroughId,
    floor_id: floorId,
    pageIndex: 0,
    kind: "pen",
    stroke: previous,
    revision,
    updated_at: "2026-07-14T00:00:00.000Z",
  };
}

function wrapper({
  children,
  isActive = true,
  activeWalkthroughId = walkthroughId,
}: PropsWithChildren<{
  isActive?: boolean;
  activeWalkthroughId?: string | null;
}>) {
  return (
    <ViewerActiveStateProvider
      value={{ isActive, walkthroughId: activeWalkthroughId }}
    >
      {children}
    </ViewerActiveStateProvider>
  );
}

function callbacks() {
  return {
    addOptimisticAnnotation: vi.fn(),
    replaceOptimisticAnnotation: vi.fn(),
    removeOptimisticAnnotation: vi.fn(),
    markAnnotationDeleted: vi.fn(),
    restoreAnnotationDeleted: vi.fn(),
    setAnnotationPatch: vi.fn(),
  };
}

function renderActions(state = callbacks()) {
  return {
    state,
    ...renderHook(
      () => useStrokeAnnotationActions({ walkthroughId, ...state }),
      { wrapper: ({ children }) => wrapper({ children }) },
    ),
  };
}

describe("useStrokeAnnotationActions", () => {
  it("keeps consecutive edits visible and rebases each save on our prior confirmed revision", async () => {
    let finishFirst!: (value: unknown) => void;
    mutateSavedAnnotationsAction.mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }));
    const last = {...next,color:'#ff0000'};
    mutateSavedAnnotationsAction.mockResolvedValueOnce({ok:true,annotations:[{id:annotationId,revision:7,updatedAt:'second',deletedAt:null,stroke:last}]});
    const confirmed=vi.fn(),state=callbacks();
    const {result}=renderHook(()=>useStrokeAnnotationActions({walkthroughId,...state,onSavedMutationConfirmed:confirmed}),{wrapper:({children})=>wrapper({children})});
    let first!:Promise<void>,second!:Promise<void>;
    await act(async()=>{first=result.current.handleStrokeUpdated(annotation(),next);await Promise.resolve();});
    await waitFor(()=>expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    await act(async()=>{second=result.current.handleStrokeUpdated({...annotation(),stroke:next},last);await Promise.resolve();});
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
    expect(result.current.mutationError).toBeNull();
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId,expect.objectContaining({stroke:last}));
    const pendingStart=state.setAnnotationPatch.mock.calls.length;
    await act(async()=>{
      finishFirst({ok:true,annotations:[{id:annotationId,revision:6,updatedAt:'first',deletedAt:null,stroke:next}]});
      await Promise.all([first,second]);
    });
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(2);
    expect(mutateSavedAnnotationsAction.mock.calls[1]![0].operations[0]).toMatchObject({annotationId,expectedRevision:6,stroke:last});
    expect(state.setAnnotationPatch.mock.calls.slice(pendingStart).every(call=>call[1].stroke===last)).toBe(true);
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId,{stroke:last,revision:7,updated_at:'second'});
    expect(confirmed.mock.calls[1]![0][0].annotation).toMatchObject({stroke:next,revision:6});
  });

  it("keeps rapid strokes visible and saves each in order while the first request is pending", async () => {
    let resolveFirst!: (value: unknown) => void;
    createAnnotationAction.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
    const saved = (id: string) => ({ ok: true, annotation: { id, walkthroughId, floorId, pageIndex: 0, kind: "pen", stroke: previous, revision: 1, updatedAt: "2026-10-16T00:00:00Z" } });
    createAnnotationAction.mockResolvedValueOnce(saved(secondAnnotationId));
    const { result, state } = renderActions();
    const stroke = { pageKey: `${floorId}:0`, floorId, pageIndex: 0, kind: "pen" as const, points: previous.points, pointerId: 7 };
    let first!: Promise<void>, second!: Promise<void>;
    await act(async () => {
      first = result.current.handleStrokeFinalized(stroke);
      second = result.current.handleStrokeFinalized({ ...stroke, pointerId: 8 });
      await Promise.resolve();
    });
    expect(new Set(state.addOptimisticAnnotation.mock.calls.map(call => call[0].id)).size).toBe(2);
    expect(createAnnotationAction).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveFirst(saved(annotationId));
      await Promise.all([first, second]);
    });
    expect(createAnnotationAction).toHaveBeenCalledTimes(2);
    expect(state.replaceOptimisticAnnotation.mock.calls.map(call => call[1].id)).toEqual([annotationId, secondAnnotationId]);
  });
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("fails closed when the exact cached viewer is missing or inactive", async () => {
    const state = callbacks();
    const { result } = renderHook(
      () => useStrokeAnnotationActions({ walkthroughId, ...state }),
      {
        wrapper: ({ children }) =>
          wrapper({
            children,
            isActive: true,
            activeWalkthroughId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          }),
      },
    );
    await act(() => result.current.handleStrokeUpdated(annotation(), next));
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
    expect(state.setAnnotationPatch).not.toHaveBeenCalled();
    expect(result.current.mutationError?.message).toMatch(/active viewer/i);
  });

  it("fails closed before optimistic state when revision is unavailable", async () => {
    const { result, state } = renderActions();
    await act(() =>
      result.current.handleStrokeUpdated(
        { ...annotation(), revision: undefined },
        next,
      ),
    );
    expect(mutateSavedAnnotationsAction).not.toHaveBeenCalled();
    expect(state.setAnnotationPatch).not.toHaveBeenCalled();
    expect(result.current.mutationError?.message).toMatch(/reload/i);
  });

  it("uses the create result revision for an immediate saved-stroke update", async () => {
    createAnnotationAction.mockResolvedValue({
      ok: true,
      annotation: {
        id: annotationId,
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "pen",
        stroke: previous,
        revision: 1,
        updatedAt: "2026-07-14T00:00:01.000Z",
      },
    });
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      mutationId: "ignored",
      annotations: [
        {
          id: annotationId,
          revision: 2,
          updatedAt: "2026-07-14T00:00:02.000Z",
          deletedAt: null,
          stroke: next,
        },
      ],
    });
    const { result, state } = renderActions();
    await act(() =>
      result.current.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: previous.points,
        pointerId: 1,
      }),
    );
    const created = state.replaceOptimisticAnnotation.mock.calls[0]?.[1] as
      AnnotationRecord | undefined;
    expect(created?.revision).toBe(1);

    await act(() => result.current.handleStrokeUpdated(created!, next));
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(
      expect.objectContaining({
        operations: [
          expect.objectContaining({
            annotationId,
            expectedRevision: 1,
            type: "update",
          }),
        ],
      }),
    );
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId, {
      stroke: next,
      revision: 2,
      updated_at: "2026-07-14T00:00:02.000Z",
    });
  });

  it("retries a lost create response with the same annotation and mutation ids", async () => {
    createAnnotationAction
      .mockResolvedValueOnce({ ok: false, reason: "Connection interrupted." })
      .mockResolvedValueOnce({
        ok: true,
        annotation: {
          id: annotationId,
          walkthroughId,
          floorId,
          pageIndex: 0,
          kind: "pen",
          stroke: previous,
          revision: 1,
          updatedAt: "2026-07-14T00:00:01.000Z",
        },
      });
    const onCreateConfirmed = vi.fn();
    const state = callbacks();
    const { result } = renderHook(
      () =>
        useStrokeAnnotationActions({
          walkthroughId,
          ...state,
          onCreateConfirmed,
        }),
      { wrapper: ({ children }) => wrapper({ children }) },
    );
    await act(() =>
      result.current.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: previous.points,
        pointerId: 1,
      }),
    );
    expect(result.current.mutationError?.retryable).toBe(true);
    await act(() => result.current.retryMutation());
    expect(createAnnotationAction).toHaveBeenCalledTimes(2);
    const first = createAnnotationAction.mock.calls[0]![0];
    const second = createAnnotationAction.mock.calls[1]![0];
    expect(second.annotationId).toBe(first.annotationId);
    expect(second.mutationId).toBe(first.mutationId);
    expect(onCreateConfirmed).toHaveBeenCalledTimes(1);
  });

  it.each(["line", "arrow", "rect", "ellipse"] as const)(
    "preserves the %s marker through a saved style update",
    async (kind) => {
      const shaped = shapeDraftStroke({
        tool: `shape-${kind}`,
        start: { xPct: 0.2, yPct: 0.2 },
        end: { xPct: 0.7, yPct: 0.7 },
        constrain: false,
        pageWidth: 1_000,
        pageHeight: 500,
        color: "#000000",
        widthPx: 2,
      })!;
      const styled = { ...shaped, color: "#ff0000", widthPx: 5 };
      mutateSavedAnnotationsAction.mockResolvedValue({
        ok: true,
        mutationId: "33333333-3333-4333-8333-333333333333",
        annotations: [
          {
            id: annotationId,
            revision: 6,
            updatedAt: "2026-07-14T00:00:01.000Z",
            deletedAt: null,
            stroke: styled,
          },
        ],
      });
      const { result, state } = renderActions();
      await act(() =>
        result.current.handleStrokeUpdated(
          { ...annotation(), stroke: shaped },
          styled,
        ),
      );
      expect(
        mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0].stroke
          .shape,
      ).toEqual({ kind });
      expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
        annotationId,
        expect.objectContaining({ stroke: expect.objectContaining({ shape: { kind } }) }),
      );
    },
  );

  it("uses the create result revision for an immediate saved-stroke delete", async () => {
    createAnnotationAction.mockResolvedValue({
      ok: true,
      annotation: {
        id: annotationId,
        walkthroughId,
        floorId,
        pageIndex: 0,
        kind: "pen",
        stroke: previous,
        revision: 1,
        updatedAt: "2026-07-14T00:00:01.000Z",
      },
    });
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      mutationId: "ignored",
      annotations: [
        {
          id: annotationId,
          revision: 2,
          updatedAt: "2026-07-14T00:00:02.000Z",
          deletedAt: "2026-07-14T00:00:02.000Z",
        },
      ],
    });
    const { result, state } = renderActions();
    await act(() =>
      result.current.handleStrokeFinalized({
        pageKey: `${floorId}:0`,
        floorId,
        pageIndex: 0,
        kind: "pen",
        points: previous.points,
        pointerId: 1,
      }),
    );
    const created = state.replaceOptimisticAnnotation.mock.calls[0]?.[1] as
      AnnotationRecord | undefined;

    await act(() => result.current.handleEraseAnnotation(created!));
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledWith(
      expect.objectContaining({
        operations: [
          {
            annotationId,
            expectedRevision: 1,
            type: "delete",
          },
        ],
      }),
    );
    expect(state.markAnnotationDeleted).toHaveBeenCalledWith(annotationId);
    expect(state.restoreAnnotationDeleted).not.toHaveBeenCalled();
  });

  it("persists partial erase updates and deletes in one ordered batch", async () => {
    const second = annotation(secondAnnotationId, 8);
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: true,
      mutationId: "ignored",
      annotations: [
        {
          id: annotationId,
          revision: 6,
          updatedAt: "updated",
          deletedAt: null,
          stroke: next,
        },
        {
          id: secondAnnotationId,
          revision: 9,
          updatedAt: "deleted",
          deletedAt: "deleted",
        },
      ],
    });
    const { result, state } = renderActions();
    await act(() =>
      result.current.handlePartialErase([
        { annotation: annotation(), stroke: next },
        { annotation: second, stroke: null },
      ]),
    );

    const input = mutateSavedAnnotationsAction.mock.calls[0]?.[0];
    expect(input.operations).toEqual([
      {
        type: "update",
        annotationId,
        expectedRevision: 5,
        stroke: next,
      },
      {
        type: "delete",
        annotationId: secondAnnotationId,
        expectedRevision: 8,
      },
    ]);
    expect(state.markAnnotationDeleted).toHaveBeenCalledWith(
      secondAnnotationId,
    );
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId, {
      stroke: next,
      revision: 6,
      updated_at: "updated",
    });
  });

  it("rolls a stale revision back and requires an authoritative reload", async () => {
    mutateSavedAnnotationsAction.mockResolvedValue({
      ok: false,
      reason: "Annotation changed. Refresh and try again.",
    });
    const { result, state } = renderActions();
    await act(() => result.current.handleStrokeUpdated(annotation(), next));
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ stroke: previous, revision: 5 }),
    );
    expect(result.current.mutationError).toEqual(
      expect.objectContaining({ retryable: false }),
    );
    expect(result.current.mutationError?.message).toMatch(/reload/i);
  });

  it("replays a failed request with the exact mutation id", async () => {
    mutateSavedAnnotationsAction
      .mockResolvedValueOnce({
        ok: false,
        reason: "Save failed.",
      })
      .mockResolvedValueOnce({
        ok: true,
        mutationId: "ignored",
        annotations: [
          {
            id: annotationId,
            revision: 6,
            updatedAt: "updated",
            deletedAt: null,
            stroke: next,
          },
        ],
      });
    const { result, state } = renderActions();
    await act(() => result.current.handleStrokeUpdated(annotation(), next));
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ stroke: previous, revision: 5 }),
    );
    expect(result.current.mutationError?.retryable).toBe(true);
    const firstMutationId =
      mutateSavedAnnotationsAction.mock.calls[0]?.[0].mutationId;

    await act(() => result.current.retryMutation());
    expect(mutateSavedAnnotationsAction.mock.calls[1]?.[0].mutationId).toBe(
      firstMutationId,
    );
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId, {
      stroke: next,
      revision: 6,
      updated_at: "updated",
    });
  });

  it("serializes mutations so a later outcome cannot arrive out of order", async () => {
    let finish!: (value: unknown) => void;
    mutateSavedAnnotationsAction.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, state } = renderActions();
    act(() => {
      void result.current.handleStrokeUpdated(annotation(), next);
    });
    await waitFor(() =>
      expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1),
    );
    await act(() =>
      result.current.handleEraseAnnotation(annotation(secondAnnotationId, 3)),
    );
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
    expect(state.markAnnotationDeleted).not.toHaveBeenCalled();
    expect(result.current.mutationError?.message).toMatch(/still saving/i);

    await act(async () =>
      finish({
        ok: true,
        mutationId: "ignored",
        annotations: [
          {
            id: annotationId,
            revision: 6,
            updatedAt: "updated",
            deletedAt: null,
            stroke: next,
          },
        ],
      }),
    );
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(
      annotationId,
      expect.objectContaining({ revision: 6 }),
    );
  });
  it("rolls back and cancels queued edits when the earlier save conflicts", async () => {
    let finish!: (value:unknown)=>void;
    mutateSavedAnnotationsAction.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    const {result,state}=renderActions();
    let first!:Promise<void>,second!:Promise<void>;
    await act(async()=>{first=result.current.handleStrokeUpdated(annotation(),next);await Promise.resolve();});
    await act(async()=>{second=result.current.handleStrokeUpdated({...annotation(),stroke:next},{...next,color:'#ff0000'});await Promise.resolve();});
    await act(async()=>{finish({ok:false,reason:'Stroke changed elsewhere.'});await Promise.all([first,second]);});
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
    expect(state.setAnnotationPatch).toHaveBeenLastCalledWith(annotationId,{stroke:previous,revision:5,updated_at:'2026-07-14T00:00:00.000Z'});
    expect(result.current.mutationError?.message).toMatch(/changed elsewhere/i);
    expect(result.current.mutationError?.retryable).toBe(false);
  });

});
