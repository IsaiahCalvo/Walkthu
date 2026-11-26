import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askForAccount, accountNeededMessage, ACCOUNT_NEEDED_EVENT } from "./account-needed";
import {
  ANNOTATION_SAVE_TIMEOUT_MS,
  ANNOTATION_SAVE_TIMEOUT_REASON,
  createAnnotationAction,
  mutateSavedAnnotationsAction,
} from "./annotation-saves";
import { deviceExportAnnotations } from "./export-source";
import { loadAnnotationLayersAction, saveAnnotationLayersAction } from "./layer-saves";
import { MAX_SOURCE_PAGE_INDEX } from "@/lib/page-order";
import { newDeviceWalkthrough } from "./model";
import { copyPageAction, savePageOrderAction } from "./page-order-saves";
import { clearDeviceWalkthroughsForTests, isDeviceWalkthrough, markDeviceWalkthrough } from "./registry";
import { addDeviceWalkthrough, readDeviceWalkthrough } from "./store";

const server = vi.hoisted(() => ({
  createAnnotationAction: vi.fn(),
  mutateSavedAnnotationsAction: vi.fn(),
  savePageOrderAction: vi.fn(),
  copyPageAction: vi.fn(),
  loadAnnotationLayersAction: vi.fn(),
  saveAnnotationLayersAction: vi.fn(),
}));

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: server.createAnnotationAction,
  mutateSavedAnnotationsAction: server.mutateSavedAnnotationsAction,
}));
vi.mock("@/app/actions/page-order-actions", () => ({
  savePageOrderAction: server.savePageOrderAction,
  copyPageAction: server.copyPageAction,
}));
vi.mock("@/app/actions/annotation-layer-actions", () => ({
  loadAnnotationLayersAction: server.loadAnnotationLayersAction,
  saveAnnotationLayersAction: server.saveAnnotationLayersAction,
}));

const FLOOR = "44444444-4444-4444-8444-444444444444";
const ASSET = "55555555-5555-4555-8555-555555555555";
const MARK = "33333333-3333-4333-8333-333333333333";
const ACCOUNT = "99999999-9999-4999-8999-999999999999";
const COPY = MAX_SOURCE_PAGE_INDEX + 1;

const stroke = {
  points: [
    { xPct: 0.1, yPct: 0.2 },
    { xPct: 0.3, yPct: 0.4 },
  ],
  color: "#111111",
  opacity: 1,
  widthPx: 2,
};

const page = (pageIndex: number, extra: Record<string, unknown> = {}) => ({
  floorId: FLOOR,
  assetId: ASSET,
  pageIndex,
  ...extra,
});

let deviceId = "";

beforeEach(async () => {
  for (const mock of Object.values(server)) mock.mockReset();
  clearDeviceWalkthroughsForTests();
  deviceId = crypto.randomUUID();
  const file = newDeviceWalkthrough({ id: deviceId, floorId: FLOOR, assetId: ASSET, filename: "Plan.pdf", size: 4 });
  expect(await addDeviceWalkthrough(file, new Uint8Array([37, 80, 68, 70]).buffer)).toBe(true);
  markDeviceWalkthrough(deviceId);
});

function serverCalls() {
  return Object.values(server).reduce((count, mock) => count + mock.mock.calls.length, 0);
}

describe("saves for a file kept on this device", () => {
  it("knows a device file from a walkthrough in an account", () => {
    expect(isDeviceWalkthrough(deviceId)).toBe(true);
    expect(isDeviceWalkthrough(ACCOUNT)).toBe(false);
    expect(isDeviceWalkthrough(null)).toBe(false);
  });

  it("keeps a mark in the browser and never calls the server", async () => {
    const made = await createAnnotationAction({
      walkthroughId: deviceId,
      mutationId: crypto.randomUUID(),
      annotationId: MARK,
      floorId: FLOOR,
      pageIndex: 0,
      kind: "pen",
      stroke,
    } as Parameters<typeof createAnnotationAction>[0]);

    expect(made).toMatchObject({ ok: true });
    const file = await readDeviceWalkthrough(deviceId);
    expect(file?.annotations.map((mark) => mark.id)).toEqual([MARK]);
    expect(deviceExportAnnotations(file!)).toMatchObject([{ id: MARK, walkthroughId: deviceId, floorId: FLOOR, pageIndex: 0 }]);

    const deleted = await mutateSavedAnnotationsAction({
      walkthroughId: deviceId,
      mutationId: crypto.randomUUID(),
      operations: [{ type: "delete", annotationId: MARK, expectedRevision: 1 }],
    });
    expect(deleted).toMatchObject({ ok: true });
    expect(deviceExportAnnotations((await readDeviceWalkthrough(deviceId))!)).toEqual([]);
    expect(serverCalls()).toBe(0);
  });

  it("keeps page changes and a page copy in the browser", async () => {
    const saved = await savePageOrderAction({ walkthroughId: deviceId, expectedRevision: 0, order: [page(1), page(0)] });
    expect(saved).toMatchObject({ ok: true, revision: 1 });

    const copied = await copyPageAction({
      walkthroughId: deviceId,
      expectedRevision: 1,
      order: [page(1), page(0), page(COPY, { sourcePageIndex: 0 })],
      copy: { floorId: FLOOR, contentPageIndex: 0, pageIndex: COPY },
    });
    expect(copied).toMatchObject({ ok: true, revision: 2 });
    expect((await readDeviceWalkthrough(deviceId))?.pageOrder.map((entry) => entry.pageIndex)).toEqual([1, 0, COPY]);
    expect(serverCalls()).toBe(0);
  });

  it("keeps layers in the browser", async () => {
    const first = await loadAnnotationLayersAction({ walkthroughId: deviceId });
    expect(first).toMatchObject({ ok: true, revision: 0 });

    const saved = await saveAnnotationLayersAction({
      walkthroughId: deviceId,
      expectedRevision: 0,
      layers: { layers: [{ id: "base", name: "Base", visible: true }], pdfOpacity: 0.5 },
    } as Parameters<typeof saveAnnotationLayersAction>[0]);
    expect(saved).toMatchObject({ ok: true, revision: 1 });
    expect(serverCalls()).toBe(0);
  });

  it("says so when the file is no longer in this browser", async () => {
    const gone = crypto.randomUUID();
    markDeviceWalkthrough(gone);

    expect(await savePageOrderAction({ walkthroughId: gone, expectedRevision: 0, order: [page(0)] })).toEqual({
      ok: false,
      reason: "This change could not be kept on this device.",
    });
    expect(serverCalls()).toBe(0);
  });
});

describe("saves for a walkthrough in an account", () => {
  it("go to the server as before", async () => {
    server.savePageOrderAction.mockResolvedValue({ ok: true, order: [], revision: 3 });
    server.mutateSavedAnnotationsAction.mockResolvedValue({ ok: false, reason: "from server" });
    const orderInput = { walkthroughId: ACCOUNT, expectedRevision: 2, order: [page(0)] };
    const markInput = { walkthroughId: ACCOUNT, mutationId: crypto.randomUUID(), operations: [] };

    expect(await savePageOrderAction(orderInput)).toEqual({ ok: true, order: [], revision: 3 });
    expect(await mutateSavedAnnotationsAction(markInput)).toEqual({ ok: false, reason: "from server" });
    expect(server.savePageOrderAction).toHaveBeenCalledWith(orderInput);
    expect(server.mutateSavedAnnotationsAction).toHaveBeenCalledWith(markInput);
  });

  it("times out stalled server annotation saves instead of hanging forever (#424)", async () => {
    vi.useFakeTimers();
    try {
      server.createAnnotationAction.mockReturnValueOnce(new Promise(() => {}));
      server.mutateSavedAnnotationsAction.mockReturnValueOnce(new Promise(() => {}));

      const createPending = createAnnotationAction({
        walkthroughId: ACCOUNT,
        mutationId: crypto.randomUUID(),
        annotationId: MARK,
        floorId: FLOOR,
        pageIndex: 0,
        kind: "highlighter",
        stroke,
      });
      const mutatePending = mutateSavedAnnotationsAction({
        walkthroughId: ACCOUNT,
        mutationId: crypto.randomUUID(),
        operations: [{ type: "delete", annotationId: MARK, expectedRevision: 1 }],
      });

      await vi.advanceTimersByTimeAsync(ANNOTATION_SAVE_TIMEOUT_MS);

      expect(await createPending).toEqual({
        ok: false,
        reason: ANNOTATION_SAVE_TIMEOUT_REASON,
      });
      expect(await mutatePending).toEqual({
        ok: false,
        reason: ANNOTATION_SAVE_TIMEOUT_REASON,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("normalizes malformed server action responses (e.g. gateway 504 undefined) to a safe failure (#425)", async () => {
    server.mutateSavedAnnotationsAction.mockResolvedValueOnce(undefined);
    const result = await mutateSavedAnnotationsAction({
      walkthroughId: ACCOUNT,
      mutationId: crypto.randomUUID(),
      operations: [{ type: "delete", annotationId: MARK, expectedRevision: 1 }],
    });
    expect(result).toEqual({ ok: false, reason: "Save failed." });
  });
});

describe("a tool that needs an account", () => {
  it("says which one, in plain words", () => {
    const target = new EventTarget();
    const heard: unknown[] = [];
    target.addEventListener(ACCOUNT_NEEDED_EVENT, (event) => heard.push((event as CustomEvent).detail));

    askForAccount("recording", target);

    expect(heard).toEqual([{ feature: "recording", message: "Recording a walkthrough needs an account. Sign in to use it." }]);
    expect(accountNeededMessage("nodes")).toBe("Nodes need an account. Sign in to use them.");
    expect(accountNeededMessage("sharing")).toBe("Sharing needs an account. Sign in to use it.");
  });
});
