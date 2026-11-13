// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  ImportedPdfAnnotationEditProvider,
  useImportedPdfAnnotationEditPageScope,
} from "./pdf-imported-annotation-overlay-edit-context";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerHistoryProvider } from "./viewer-history";
import { requestAnnotationHistory } from "./stroke-layer/undo-command-bus";

const mocks = vi.hoisted(() => ({ commit: vi.fn() }));
vi.mock("@/app/actions/imported-pdf-annotation-actions", () => ({
  commitImportedPdfAnnotationEditsAction: mocks.commit,
}));

import { useImportedAnnotationEditActions } from "./use-imported-annotation-edit-actions";

const WALK = "11111111-1111-4111-8111-111111111111";
const FLOOR = "22222222-2222-4222-8222-222222222222";
const ASSET = "33333333-3333-4333-8333-333333333333";

const before: PdfImportedAnnotation = {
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
};
const after = { ...before, left: 50 };

function savedRow(leftPct: number, revision: number) {
  return {
    sourceId: "ink-1",
    box: { leftPct, topPct: 0.1, widthPct: 0.3, heightPct: 0.2 },
    rotationDeg: 0,
    hidden: false,
    revision,
    updatedAt: "2026-11-13T00:00:00.000Z",
  };
}

function Page({ applied }: { applied: (edits: unknown) => void }) {
  const scope = useImportedPdfAnnotationEditPageScope(`${FLOOR}:0`);
  const actions = useImportedAnnotationEditActions({
    scope,
    pageWidth: 100,
    pageHeight: 200,
    rollbackAnnotation: vi.fn(),
    applyPersistedEdits: applied,
  });
  return (
    <button
      type="button"
      onClick={() => void actions.commitEdit({ before, after })}
    >
      Move
    </button>
  );
}

async function press(direction: "undo" | "redo") {
  await act(async () => {
    requestAnnotationHistory(WALK, direction);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("undo for imported PDF markup edits", () => {
  it("moves the markup back on undo and forward again on redo", async () => {
    const applied = vi.fn();
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: WALK, isActive: true }}
      >
        <ViewerHistoryProvider walkthroughId={WALK}>
          <ImportedPdfAnnotationEditProvider
            walkthroughId={WALK}
            floors={[
              {
                id: FLOOR,
                active_asset_id: ASSET,
                floor_assets: [{ id: ASSET }],
              },
            ]}
          >
            <Page applied={applied} />
          </ImportedPdfAnnotationEditProvider>
        </ViewerHistoryProvider>
      </ViewerActiveStateProvider>,
    );

    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [savedRow(0.5, 1)],
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Move" }));
    });

    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [savedRow(0.1, 2)],
    });
    await press("undo");
    const undoCall = mocks.commit.mock.calls[1]![0];
    expect(undoCall.edits[0]).toMatchObject({
      sourceId: "ink-1",
      expectedRevision: 1,
      hidden: false,
    });
    expect(undoCall.edits[0].box.leftPct).toBeCloseTo(0.1);
    expect(applied).toHaveBeenLastCalledWith([
      expect.objectContaining({ revision: 2 }),
    ]);

    mocks.commit.mockResolvedValueOnce({
      ok: true,
      idempotent: false,
      edits: [savedRow(0.5, 3)],
    });
    await press("redo");
    const redoCall = mocks.commit.mock.calls[2]![0];
    expect(redoCall.edits[0].expectedRevision).toBe(2);
    expect(redoCall.edits[0].box.leftPct).toBeCloseTo(0.5);
    expect(applied).toHaveBeenLastCalledWith([
      expect.objectContaining({ revision: 3 }),
    ]);
  });
});
