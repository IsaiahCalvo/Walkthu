import { describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import {
  historyCommandForCreate,
  historyCommandForSavedMutation,
  renewHistoryCommand,
  syncHistoryCommandRevisions,
} from "./annotation-history-mutation";
import { shapeDraftStroke } from "./shape-geometry";

const walkthroughId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const annotationId = "11111111-1111-4111-8111-111111111111";
const stroke = {
  points: [{ xPct: 0.1, yPct: 0.2 }],
  geometry: {
    type: "centerline" as const,
    segments: [[{ xPct: 0.1, yPct: 0.2 }]],
  },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};
const annotation: AnnotationRecord = {
  id: annotationId,
  walkthrough_id: walkthroughId,
  floor_id: null,
  pageIndex: 0,
  kind: "pen",
  stroke,
  revision: 1,
  updated_at: "2026-07-14T00:00:00.000Z",
};

describe("annotation history mutation commands", () => {
  it("turns a confirmed create into delete/restore CAS and renews revision", () => {
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => cryptoUuid()) });
    const command = historyCommandForCreate(annotation)!;
    expect(command.undo.changes[0]?.operation).toMatchObject({
      type: "delete",
      expectedRevision: 1,
    });
    const renewed = renewHistoryCommand(command, "undo", [
      {
        id: annotationId,
        revision: 2,
        updatedAt: "2026-07-14T00:00:01.000Z",
        deletedAt: "2026-07-14T00:00:01.000Z",
      },
    ]);
    expect(renewed?.redo.changes[0]?.operation).toMatchObject({
      type: "restore",
      expectedRevision: 2,
    });
    vi.unstubAllGlobals();
  });

  it("records authoritative update state and rejects mixed walkthroughs", () => {
    const after = { ...stroke, color: "#ff0000" };
    const rows = [
      {
        id: annotationId,
        revision: 2,
        updatedAt: "2026-07-14T00:00:01.000Z",
        deletedAt: null,
        stroke: after,
      },
    ];
    const command = historyCommandForSavedMutation({
      walkthroughId,
      changes: [{ annotation, stroke: after }],
      rows,
    });
    expect(command?.undo.changes[0]?.operation).toMatchObject({
      type: "update",
      expectedRevision: 2,
      stroke,
    });
    expect(
      historyCommandForSavedMutation({
        walkthroughId,
        changes: [
          {
            annotation: { ...annotation, walkthrough_id: cryptoUuid() },
            stroke: after,
          },
        ],
        rows,
      }),
    ).toBeNull();
  });

  it("says 0 when an undo puts back a mark that had no order", () => {
    const row = {
      id: annotationId,
      revision: 2,
      updatedAt: "2026-07-14T00:00:01.000Z",
      deletedAt: null,
      stroke: { ...stroke, stackOrder: -1 },
    };
    const command = historyCommandForSavedMutation({
      walkthroughId,
      changes: [{ annotation, stroke: { ...stroke, stackOrder: -1 } }],
      rows: [row],
    });
    expect(command?.undo.changes[0]?.operation).toMatchObject({ type: "update", stroke: { stackOrder: 0 } });
    // The 0 is still there after the server cleans the mark up.
    const undo = command!.undo.changes[0]!.operation as { stroke: unknown };
    expect(normalizeAnnotationStroke(undo.stroke)).toMatchObject({ ok: true, value: { stackOrder: 0 } });
  });

  it("rejects unconfirmed create identities and revisions", () => {
    expect(historyCommandForCreate({ ...annotation, id: "temp" })).toBeNull();
    expect(historyCommandForCreate({ ...annotation, revision: undefined })).toBeNull();
  });

  it.each(["line", "arrow", "rect", "ellipse"] as const)(
    "preserves the %s marker through delete and restore history rows",
    (kind) => {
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
      const command = historyCommandForCreate({ ...annotation, stroke: shaped })!;
      const canonical = normalizeAnnotationStroke(shaped);
      expect(canonical.ok).toBe(true);
      if (!canonical.ok) return;
      const afterDelete = renewHistoryCommand(command, "undo", [
        {
          id: annotationId,
          revision: 2,
          updatedAt: "2026-07-14T00:00:01.000Z",
          deletedAt: "2026-07-14T00:00:01.000Z",
        },
      ])!;
      expect(afterDelete.redo.changes[0]?.annotation.stroke.shape).toEqual({
        kind,
      });
      const afterRestore = renewHistoryCommand(afterDelete, "redo", [
        {
          id: annotationId,
          revision: 3,
          updatedAt: "2026-07-14T00:00:02.000Z",
          deletedAt: null,
          stroke: canonical.value,
        },
      ])!;
      expect(afterRestore.undo.changes[0]?.annotation.stroke.shape).toEqual({
        kind,
      });
    },
  );

  it("advances queued command expectedRevision from confirmed local mutations (#483)", () => {
    const createCmd = historyCommandForCreate(annotation)!;
    expect(createCmd.undo.changes[0]?.operation).toMatchObject({
      type: "delete",
      expectedRevision: 1,
    });
    const synced = syncHistoryCommandRevisions(createCmd, [
      {
        id: annotationId,
        revision: 3,
        updatedAt: "2026-07-14T00:00:03.000Z",
        deletedAt: null,
        stroke,
      },
    ]);
    expect(synced.undo.changes[0]?.operation).toMatchObject({
      type: "delete",
      expectedRevision: 3,
    });
    expect(synced.undo.changes[0]?.annotation.revision).toBe(3);
    expect(synced.undo.mutationId).not.toBe(createCmd.undo.mutationId);

    // Unrelated rows leave the command object untouched.
    const untouched = syncHistoryCommandRevisions(synced, [
      {
        id: "99999999-9999-4999-8999-999999999999",
        revision: 9,
        updatedAt: "2026-07-14T00:00:09.000Z",
        deletedAt: null,
      },
    ]);
    expect(untouched).toBe(synced);
  });
});

function cryptoUuid() {
  return "22222222-2222-4222-8222-222222222222";
}
