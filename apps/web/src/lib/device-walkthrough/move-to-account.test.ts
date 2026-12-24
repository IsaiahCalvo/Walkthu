import { describe, expect, it, vi } from "vitest";

import { MAX_SOURCE_PAGE_INDEX } from "@/lib/page-order";
import type { DeviceAnnotation, DeviceMove, DeviceWalkthrough } from "./model";
import { markBatches, moveDeviceWalkthroughToAccount, type MoveDeps } from "./move-to-account";

const ID = "11111111-1111-4111-8111-111111111111";
const DEVICE_FLOOR = "44444444-4444-4444-8444-444444444444";
const DEVICE_ASSET = "55555555-5555-4555-8555-555555555555";
const ACCOUNT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACCOUNT_FLOOR = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACCOUNT_ASSET = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const NOW = "2026-11-16T12:00:00.000Z";

function mark(n: number, extra: Partial<DeviceAnnotation> = {}): DeviceAnnotation {
  return {
    id: `33333333-3333-4333-8333-${String(n).padStart(12, "0")}`,
    floorId: DEVICE_FLOOR,
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.3, yPct: 0.4 },
      ],
      color: "#111111",
      opacity: 1,
      widthPx: 2,
    } as DeviceAnnotation["stroke"],
    revision: 1,
    updatedAt: NOW,
    deletedAt: null,
    ...extra,
  };
}

function deviceFile(extra: Partial<DeviceWalkthrough> = {}): DeviceWalkthrough {
  return {
    id: ID,
    floorId: DEVICE_FLOOR,
    assetId: DEVICE_ASSET,
    name: "Plan",
    filename: "Plan.pdf",
    size: 4,
    createdAt: NOW,
    updatedAt: NOW,
    pageOrder: [],
    pageOrderRevision: 0,
    annotations: [],
    layers: null,
    layersRevision: 0,
    importedEdits: [],
    ...extra,
  };
}

/** Fake server and browser. `fail` names a step that fails once. */
function fakes(file: DeviceWalkthrough | null, fail: Partial<Record<keyof MoveDeps, number>> = {}) {
  let stored = file;
  const calls: string[] = [];
  let ids = 0;
  const failing = { ...fail };
  const shouldFail = (step: keyof MoveDeps) => {
    if (!failing[step]) return false;
    failing[step]! -= 1;
    return true;
  };
  const deps: MoveDeps = {
    upload: vi.fn(async (picked: File) => {
      calls.push(`upload:${picked.name}`);
      if (shouldFail("upload")) return { ok: false as const, reason: "Upload failed." };
      return { ok: true as const, walkthroughId: ACCOUNT, floorId: ACCOUNT_FLOOR, assetId: ACCOUNT_ASSET };
    }),
    saveLayers: vi.fn(async ({ expectedRevision }) => {
      calls.push(`layers:${expectedRevision}`);
      if (shouldFail("saveLayers")) return { ok: false as const, reason: "No." };
      return { ok: true as const };
    }),
    savePageOrder: vi.fn(async ({ expectedRevision }) => {
      calls.push(`order:${expectedRevision}`);
      if (shouldFail("savePageOrder")) return { ok: false as const, conflict: true as const, revision: 3 };
      return { ok: true as const };
    }),
    mutateMarks: vi.fn(async (input: unknown) => {
      const { mutationId, operations } = input as { mutationId: string; operations: unknown[] };
      calls.push(`marks:${mutationId}:${operations.length}`);
      if (shouldFail("mutateMarks")) return { ok: false as const, reason: "Save failed." };
      return { ok: true as const, mutationId, annotations: [] };
    }),
    commitEdits: vi.fn(async ({ pageIndex, mutationId }) => {
      calls.push(`edits:${pageIndex}:${mutationId}`);
      return { ok: !shouldFail("commitEdits") };
    }),
    saveFormValues: vi.fn(async (_walkthroughId: string, rows: Array<{ assetId: string; fieldId: string; value: unknown }>) => {
      calls.push(`fields:${rows.map((row) => `${row.assetId}:${row.fieldId}=${row.value}`).join(",")}`);
      return !shouldFail("saveFormValues");
    }),
    readFile: vi.fn(async () => stored),
    readBytes: vi.fn(async () => (stored ? new ArrayBuffer(4) : null)),
    saveProgress: vi.fn(async (_id: string, move: DeviceMove) => {
      if (!stored || shouldFail("saveProgress")) return false;
      stored = { ...stored, move };
      return true;
    }),
    remove: vi.fn(async () => {
      calls.push("remove");
      stored = null;
      return true;
    }),
    newId: () => `22222222-2222-4222-8222-${String(++ids).padStart(12, "0")}`,
  };
  return { deps, calls, stored: () => stored };
}

describe("moveDeviceWalkthroughToAccount", () => {
  it("saves layers, page order, marks and PDF mark edits, then removes the device copy", async () => {
    const copy = MAX_SOURCE_PAGE_INDEX + 1;
    const file = deviceFile({
      layers: { layers: [], activeLayerId: null } as unknown as DeviceWalkthrough["layers"],
      pageOrder: [
        { floorId: DEVICE_FLOOR, assetId: DEVICE_ASSET, pageIndex: 0 },
        { floorId: DEVICE_FLOOR, assetId: DEVICE_ASSET, pageIndex: copy, sourcePageIndex: 0 },
      ],
      annotations: [mark(1), mark(2, { pageIndex: copy }), mark(3, { deletedAt: NOW })],
      importedEdits: [
        {
          sourceId: "pdf-annot-1",
          box: { x: 1, y: 2, width: 3, height: 4 },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          floorId: DEVICE_FLOOR,
          assetId: DEVICE_ASSET,
          sourceAssetId: DEVICE_ASSET,
          pageIndex: 0,
        } as unknown as DeviceWalkthrough["importedEdits"][number],
      ],
    });
    const { deps, calls, stored } = fakes(file);

    const result = await moveDeviceWalkthroughToAccount(ID, deps);

    expect(result).toEqual({ ok: true, walkthroughId: ACCOUNT });
    expect(calls).toEqual([
      "upload:Plan.pdf",
      "layers:0",
      "order:0",
      "marks:22222222-2222-4222-8222-000000000001:2",
      "edits:0:22222222-2222-4222-8222-000000000002",
      "remove",
    ]);
    expect(stored()).toBeNull();

    // The page order points at the account's plan, and keeps the added page.
    const order = vi.mocked(deps.savePageOrder).mock.calls[0]![0].order;
    expect(order).toEqual([
      { floorId: ACCOUNT_FLOOR, assetId: ACCOUNT_ASSET, pageIndex: 0 },
      { floorId: ACCOUNT_FLOOR, assetId: ACCOUNT_ASSET, pageIndex: copy, sourcePageIndex: 0 },
    ]);
    // Marks land on the account's plan; the deleted one stays behind.
    const sent = vi.mocked(deps.mutateMarks).mock.calls[0]![0] as {
      walkthroughId: string;
      operations: { annotationId: string; floorId: string; pageIndex: number }[];
    };
    expect(sent.walkthroughId).toBe(ACCOUNT);
    expect(sent.operations.map((op) => [op.annotationId, op.floorId, op.pageIndex])).toEqual([
      [mark(1).id, ACCOUNT_FLOOR, 0],
      [mark(2).id, ACCOUNT_FLOOR, copy],
    ]);
    expect(vi.mocked(deps.commitEdits).mock.calls[0]![0]).toMatchObject({
      walkthroughId: ACCOUNT,
      floorId: ACCOUNT_FLOOR,
      assetId: ACCOUNT_ASSET,
      sourceAssetId: ACCOUNT_ASSET,
      edits: [{ sourceId: "pdf-annot-1", expectedRevision: 0 }],
    });
  });

  it("skips steps with nothing to save", async () => {
    const { deps, calls } = fakes(deviceFile());
    expect(await moveDeviceWalkthroughToAccount(ID, deps)).toEqual({ ok: true, walkthroughId: ACCOUNT });
    expect(calls).toEqual(["upload:Plan.pdf", "remove"]);
  });

  it("saves page order again with the server's revision after a clash", async () => {
    const file = deviceFile({ pageOrder: [{ floorId: DEVICE_FLOOR, assetId: DEVICE_ASSET, pageIndex: 0, hidden: true }, { floorId: DEVICE_FLOOR, assetId: DEVICE_ASSET, pageIndex: 1 }] });
    const { deps, calls } = fakes(file, { savePageOrder: 1 });
    expect((await moveDeviceWalkthroughToAccount(ID, deps)).ok).toBe(true);
    expect(calls).toEqual(["upload:Plan.pdf", "order:0", "order:3", "remove"]);
  });

  it("keeps the device copy when a step fails, then carries on in the same walkthrough", async () => {
    const file = deviceFile({ annotations: [mark(1)] });
    const { deps, calls, stored } = fakes(file, { mutateMarks: 1 });

    const first = await moveDeviceWalkthroughToAccount(ID, deps);
    expect(first).toMatchObject({ ok: false, walkthroughId: ACCOUNT });
    expect(stored()?.move?.pendingMarks?.ids).toEqual([mark(1).id]);
    expect(calls).not.toContain("remove");

    const second = await moveDeviceWalkthroughToAccount(ID, deps);
    expect(second).toEqual({ ok: true, walkthroughId: ACCOUNT });
    // One upload only, and the unconfirmed batch goes again with its first id.
    expect(calls.filter((call) => call.startsWith("upload"))).toHaveLength(1);
    expect(calls.filter((call) => call.startsWith("marks"))).toEqual([
      "marks:22222222-2222-4222-8222-000000000001:1",
      "marks:22222222-2222-4222-8222-000000000001:1",
    ]);
    expect(stored()).toBeNull();
  });

  it("resends a page's PDF mark edits with the same id after a failure", async () => {
    const edit = {
      sourceId: "pdf-annot-1",
      box: { x: 1, y: 2, width: 3, height: 4 },
      rotationDeg: 90,
      hidden: false,
      revision: 1,
      floorId: DEVICE_FLOOR,
      assetId: DEVICE_ASSET,
      sourceAssetId: DEVICE_ASSET,
      pageIndex: 2,
    } as unknown as DeviceWalkthrough["importedEdits"][number];
    const { deps, calls } = fakes(deviceFile({ importedEdits: [edit] }), { commitEdits: 1 });
    expect((await moveDeviceWalkthroughToAccount(ID, deps)).ok).toBe(false);
    expect((await moveDeviceWalkthroughToAccount(ID, deps)).ok).toBe(true);
    const sends = calls.filter((call) => call.startsWith("edits"));
    expect(sends).toHaveLength(2);
    expect(sends[0]).toBe(sends[1]);
  });

  it("hands typed form fields over before the device's copy goes", async () => {
    const field = { assetId: DEVICE_ASSET, fieldId: "11R", fieldName: "name", fieldType: "text", value: "Ana" };
    const { deps, calls } = fakes(deviceFile({ formValues: [field] }), { saveFormValues: 1 });
    expect((await moveDeviceWalkthroughToAccount(ID, deps)).ok).toBe(false);
    expect(calls).not.toContain("remove");
    expect((await moveDeviceWalkthroughToAccount(ID, deps)).ok).toBe(true);
    expect(calls.slice(-2)).toEqual([`fields:${ACCOUNT_ASSET}:11R=Ana`, "remove"]);
  });

  it("does not upload when the browser can't note the move, so a second try won't upload twice", async () => {
    const { deps, calls, stored } = fakes(deviceFile(), { saveProgress: 1 });
    const result = await moveDeviceWalkthroughToAccount(ID, deps);
    expect(result).toMatchObject({ ok: false, walkthroughId: ACCOUNT });
    expect(calls).toEqual(["upload:Plan.pdf"]);
    expect(stored()).not.toBeNull();
  });

  it("says so when the file is gone or the upload fails", async () => {
    expect(await moveDeviceWalkthroughToAccount(ID, fakes(null).deps)).toEqual({
      ok: false,
      reason: "This file is no longer on this device.",
    });
    const { deps, stored } = fakes(deviceFile(), { upload: 1 });
    expect(await moveDeviceWalkthroughToAccount(ID, deps)).toEqual({ ok: false, reason: "Upload failed." });
    expect(stored()?.move).toBeUndefined();
  });
});

describe("markBatches", () => {
  it("keeps each batch inside the server's limits", () => {
    const marks = Array.from({ length: 95 }, (_, n) => mark(n + 1));
    expect(markBatches(marks).map((batch) => batch.length)).toEqual([40, 40, 15]);
  });

  it("splits on points as well as count", () => {
    const points = Array.from({ length: 8_000 }, (_, n) => ({ xPct: (n % 100) / 100, yPct: n / 8_000 }));
    const big = (n: number) => mark(n, { stroke: { ...mark(n).stroke, points } as DeviceAnnotation["stroke"] });
    expect(markBatches([big(1), big(2), big(3)]).map((batch) => batch.length)).toEqual([1, 1, 1]);
  });

  it("returns no batches for no marks", () => {
    expect(markBatches([])).toEqual([]);
  });
});
