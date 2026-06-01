import { PdfErrorCode } from "@embedpdf/models";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  enqueuePdfRender,
  getPrototypeRenderQueueSnapshotForTest,
  resetPrototypeRenderQueueForTest,
  type PdfRenderTask,
} from "./embedpdf-prototype-render-queue";

const flushMicrotasks = () => new Promise<void>((resolve) => queueMicrotask(resolve));

function createRenderTask() {
  return {
    abort: vi.fn(),
  } as unknown as PdfRenderTask & { abort: ReturnType<typeof vi.fn> };
}

describe("embedpdf prototype render queue", () => {
  beforeEach(() => {
    resetPrototypeRenderQueueForTest();
  });

  it("aborts active render tasks through the queue handle", async () => {
    const task = createRenderTask();
    const handle = enqueuePdfRender({
      documentId: "doc-1",
      id: "active",
      label: "preview",
      pageIndex: 0,
      priority: 1,
      start: () => task,
    });

    await flushMicrotasks();

    expect(getPrototypeRenderQueueSnapshotForTest().activeIds).toEqual(["active"]);
    handle.abort({ code: PdfErrorCode.Cancelled, message: "stop" });

    expect(task.abort).toHaveBeenCalledWith({
      code: PdfErrorCode.Cancelled,
      message: "stop",
    });
  });

  it("replaces queued duplicate jobs before they start", async () => {
    enqueuePdfRender({
      documentId: "doc-1",
      id: "active",
      label: "preview",
      pageIndex: 0,
      priority: 0,
      start: () => createRenderTask(),
    });
    await flushMicrotasks();

    const firstStart = vi.fn(() => createRenderTask());
    const secondStart = vi.fn(() => createRenderTask());
    enqueuePdfRender({
      documentId: "doc-1",
      id: "dup",
      label: "preview",
      pageIndex: 1,
      priority: 2,
      start: firstStart,
    });
    enqueuePdfRender({
      documentId: "doc-1",
      id: "dup",
      label: "preview",
      pageIndex: 1,
      priority: 1,
      start: secondStart,
    });

    expect(getPrototypeRenderQueueSnapshotForTest().queued).toEqual([
      {
        id: "dup",
        documentId: "doc-1",
        label: "preview",
        pageIndex: 1,
        priority: 1,
        aborted: false,
      },
    ]);
    expect(firstStart).not.toHaveBeenCalled();
    expect(secondStart).not.toHaveBeenCalled();
  });

  it("drops stale queued previews when a full render is queued for the same page", async () => {
    enqueuePdfRender({
      documentId: "doc-1",
      id: "active",
      label: "preview",
      pageIndex: 0,
      priority: 0,
      start: () => createRenderTask(),
    });
    await flushMicrotasks();

    enqueuePdfRender({
      documentId: "doc-1",
      id: "preview",
      label: "preview",
      pageIndex: 2,
      priority: 2,
      start: () => createRenderTask(),
    });
    enqueuePdfRender({
      documentId: "doc-1",
      id: "full",
      label: "full",
      pageIndex: 2,
      priority: 1,
      start: () => createRenderTask(),
    });

    expect(getPrototypeRenderQueueSnapshotForTest().queued.map((job) => job.id)).toEqual(["full"]);
  });

  it("starts the next queued render after the active task finishes", async () => {
    const active = {
      finish: undefined as (() => void) | undefined,
    };
    const queuedStart = vi.fn(() => createRenderTask());

    enqueuePdfRender({
      documentId: "doc-1",
      id: "active",
      label: "preview",
      pageIndex: 0,
      priority: 0,
      start: (finish) => {
        active.finish = finish;
        return createRenderTask();
      },
    });
    await flushMicrotasks();

    enqueuePdfRender({
      documentId: "doc-1",
      id: "queued",
      label: "full",
      pageIndex: 1,
      priority: 1,
      start: queuedStart,
    });
    expect(queuedStart).not.toHaveBeenCalled();

    expect(active.finish).toEqual(expect.any(Function));
    active.finish?.();
    await flushMicrotasks();

    expect(queuedStart).toHaveBeenCalledTimes(1);
    expect(getPrototypeRenderQueueSnapshotForTest().activeIds).toEqual(["queued"]);
  });
});
