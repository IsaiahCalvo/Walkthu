// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportedAnnotationEdit } from "./pdf-imported-annotation-edits";
import { useImportedAnnotationEditActions } from "./use-imported-annotation-edit-actions";

const saveImportedAnnotationEditAction = vi.fn();

vi.mock("@/app/actions/annotation-actions", () => ({
  saveImportedAnnotationEditAction: (...args: unknown[]) =>
    saveImportedAnnotationEditAction(...args),
  listImportedAnnotationEditsAction: vi.fn(),
}));

function edit(sourceId: string, leftPct: number): ImportedAnnotationEdit {
  return {
    sourceId,
    box: { leftPct, topPct: 0.1, widthPct: 0.2, heightPct: 0.2 },
    rotationDeg: 0,
    hidden: false,
  };
}

describe("useImportedAnnotationEditActions", () => {
  const applyEditsLocal = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderActions(walkthroughId?: string) {
    return renderHook(() =>
      useImportedAnnotationEditActions({
        walkthroughId,
        floorId: "floor-1",
        pageIndex: 3,
        applyEditsLocal,
      }),
    ).result.current;
  }

  it("applies optimistic edits then persists each one", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    saveImportedAnnotationEditAction.mockResolvedValue({
      ok: true,
      id: "row-1",
      updatedAt: "t",
    });
    const { handleEditsCommitted } = renderActions("walkthrough-1");

    await handleEditsCommitted([
      { edit: edit("a", 0.2), previous: edit("a", 0.1) },
      { edit: edit("b", 0.4), previous: edit("b", 0.3) },
    ]);

    expect(applyEditsLocal).toHaveBeenCalledTimes(1);
    expect(applyEditsLocal).toHaveBeenCalledWith([
      edit("a", 0.2),
      edit("b", 0.4),
    ]);
    expect(saveImportedAnnotationEditAction).toHaveBeenCalledTimes(2);
    expect(saveImportedAnnotationEditAction).toHaveBeenCalledWith({
      walkthroughId: "walkthrough-1",
      floorId: "floor-1",
      pageIndex: 3,
      edit: edit("a", 0.2),
    });
    log.mockRestore();
  });

  it("rolls back only the failed edit", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    saveImportedAnnotationEditAction
      .mockResolvedValueOnce({ ok: true, id: "row-1", updatedAt: "t" })
      .mockResolvedValueOnce({ ok: false, reason: "nope" });
    const { handleEditsCommitted } = renderActions("walkthrough-1");

    await handleEditsCommitted([
      { edit: edit("a", 0.2), previous: edit("a", 0.1) },
      { edit: edit("b", 0.4), previous: edit("b", 0.3) },
    ]);

    expect(applyEditsLocal).toHaveBeenCalledTimes(2);
    expect(applyEditsLocal).toHaveBeenLastCalledWith([edit("b", 0.3)]);
    expect(warn).toHaveBeenCalledWith(
      "[pdf:annotations:edit-failed]",
      expect.objectContaining({ sourceId: "b", reason: "nope" }),
    );
    log.mockRestore();
    warn.mockRestore();
  });

  it("rolls back when the action throws", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    saveImportedAnnotationEditAction.mockRejectedValue(new Error("offline"));
    const { handleEditsCommitted } = renderActions("walkthrough-1");

    await handleEditsCommitted([
      { edit: edit("a", 0.2), previous: edit("a", 0.1) },
    ]);

    expect(applyEditsLocal).toHaveBeenLastCalledWith([edit("a", 0.1)]);
    log.mockRestore();
    warn.mockRestore();
  });

  it("keeps edits local-only without a walkthrough id", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { handleEditsCommitted } = renderActions(undefined);

    await handleEditsCommitted([
      { edit: edit("a", 0.2), previous: edit("a", 0.1) },
    ]);

    expect(applyEditsLocal).toHaveBeenCalledWith([edit("a", 0.2)]);
    expect(saveImportedAnnotationEditAction).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
