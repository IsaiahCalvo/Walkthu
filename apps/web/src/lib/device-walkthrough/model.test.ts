import { describe, expect, it } from "vitest";

import { MAX_SOURCE_PAGE_INDEX } from "@/lib/page-order";
import {
  applyAnnotationMutation,
  applyLayers,
  applyImportedEdits,
  applyPageCopy,
  applyPageOrder,
  deviceWalkthroughDetails,
  displayName,
  newDeviceWalkthrough,
  type DeviceWalkthrough,
} from "./model";

const ID = "11111111-1111-4111-8111-111111111111";
const FLOOR = "44444444-4444-4444-8444-444444444444";
const ASSET = "55555555-5555-4555-8555-555555555555";
const MARK = "33333333-3333-4333-8333-333333333333";
const MARK_2 = "66666666-6666-4666-8666-666666666666";
const NOW = "2026-11-16T12:00:00.000Z";
const LATER = "2026-11-16T12:05:00.000Z";
// An added page (a copy, a blank) takes an index past any page of the file.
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

let nextMutation = 0;
function mutation(operations: unknown[], walkthroughId = ID) {
  nextMutation += 1;
  return {
    walkthroughId,
    mutationId: `22222222-2222-4222-8222-${String(nextMutation).padStart(12, "0")}`,
    operations,
  };
}

const create = (annotationId = MARK, pageIndex = 0) => ({
  type: "create",
  annotationId,
  floorId: FLOOR,
  pageIndex,
  kind: "pen",
  stroke,
});

function fresh(): DeviceWalkthrough {
  return newDeviceWalkthrough({ id: ID, floorId: FLOOR, assetId: ASSET, filename: "Level 2 plan.pdf", size: 64, now: NOW });
}

function withMark(pageIndex = 0): DeviceWalkthrough {
  const made = applyAnnotationMutation(fresh(), mutation([create(MARK, pageIndex)]), NOW);
  expect(made.result.ok).toBe(true);
  return made.file;
}

const page = (pageIndex: number, extra: Record<string, unknown> = {}) => ({
  floorId: FLOOR,
  assetId: ASSET,
  pageIndex,
  ...extra,
});

describe("a no-account file", () => {
  it("is named after its PDF", () => {
    expect(displayName("Level 2 plan.pdf")).toBe("Level 2 plan");
    expect(displayName("  .PDF ")).toBe("Untitled");
    expect(fresh().name).toBe("Level 2 plan");
  });

  it("opens in the viewer as one plan with its marks and page order", () => {
    const file = applyPageOrder(withMark(2), { expectedRevision: 0, order: [page(1), page(0), page(2)] }, NOW).file;
    const details = deviceWalkthroughDetails(file, "blob:pdf");

    expect(details.id).toBe(ID);
    expect(details.detailLevel).toBe("full");
    expect(details.floors).toHaveLength(1);
    expect(details.floors[0]!.id).toBe(FLOOR);
    expect(details.floors[0]!.floor_assets[0]).toMatchObject({ id: ASSET, kind: "source", format: "pdf", signedUrl: "blob:pdf" });
    expect(details.nodes).toEqual([]);
    expect(details.pageOrder?.map((entry) => entry.pageIndex)).toEqual([1, 0, 2]);
    expect(details.pageOrderRevision).toBe(1);
    expect(details.annotationsByPage?.[`${FLOOR}:2`]?.map((mark) => mark.id)).toEqual([MARK]);
  });
});

describe("marks on a no-account file", () => {
  it("keeps a new mark and hands back the saved row", () => {
    const made = applyAnnotationMutation(fresh(), mutation([create()]), NOW);

    expect(made.result).toMatchObject({ ok: true });
    expect(made.file.annotations).toHaveLength(1);
    expect(made.file.annotations[0]).toMatchObject({ id: MARK, pageIndex: 0, revision: 1, deletedAt: null });
    expect(made.file.updatedAt).toBe(NOW);
  });

  it("changes, deletes and brings back a mark, one revision at a time", () => {
    const moved = applyAnnotationMutation(
      withMark(),
      mutation([{ type: "update", annotationId: MARK, expectedRevision: 1, stroke: { ...stroke, widthPx: 4 } }]),
      LATER,
    );
    expect(moved.result.ok).toBe(true);
    expect(moved.file.annotations[0]).toMatchObject({ revision: 2, updatedAt: LATER });
    expect((moved.file.annotations[0]!.stroke as { widthPx: number }).widthPx).toBe(4);

    const deleted = applyAnnotationMutation(moved.file, mutation([{ type: "delete", annotationId: MARK, expectedRevision: 2 }]), LATER);
    expect(deleted.result.ok).toBe(true);
    expect(deleted.file.annotations[0]).toMatchObject({ revision: 3, deletedAt: LATER });
    expect(deviceWalkthroughDetails(deleted.file, "blob:pdf").annotationsByPage?.[`${FLOOR}:0`] ?? []).toEqual([]);

    const restored = applyAnnotationMutation(deleted.file, mutation([{ type: "restore", annotationId: MARK, expectedRevision: 3 }]), LATER);
    expect(restored.result.ok).toBe(true);
    expect(restored.file.annotations[0]).toMatchObject({ revision: 4, deletedAt: null });
  });

  it("refuses a change made against an old copy of the mark", () => {
    const file = withMark();
    const stale = applyAnnotationMutation(file, mutation([{ type: "delete", annotationId: MARK, expectedRevision: 7 }]), LATER);

    expect(stale.result).toEqual({ ok: false, reason: "Annotation changed. Refresh and try again." });
    expect(stale.file).toBe(file);
  });

  it("saves all of a change or none of it", () => {
    const file = withMark();
    const mixed = applyAnnotationMutation(
      file,
      mutation([create(MARK_2), { type: "delete", annotationId: MARK, expectedRevision: 9 }]),
      LATER,
    );

    expect(mixed.result.ok).toBe(false);
    expect(mixed.file).toBe(file);
  });

  it("refuses a mark for another file or another plan", () => {
    const file = fresh();
    const other = "77777777-7777-4777-8777-777777777777";

    expect(applyAnnotationMutation(file, mutation([create()], other)).result).toEqual({ ok: false, reason: "Annotation unavailable." });
    expect(applyAnnotationMutation(file, mutation([{ ...create(), floorId: other }])).result).toEqual({ ok: false, reason: "Plan not found." });
    expect(applyAnnotationMutation(file, { nonsense: true }).result.ok).toBe(false);
  });
});

describe("pages of a no-account file", () => {
  it("keeps a new order, a turned page and a hidden page", () => {
    const order = [page(2, { rotation: 90 }), page(0), page(1, { hidden: true })];
    const saved = applyPageOrder(fresh(), { expectedRevision: 0, order }, LATER);

    expect(saved.result).toMatchObject({ ok: true, revision: 1 });
    expect(saved.file.pageOrder).toEqual(order);
    expect(saved.file.pageOrderRevision).toBe(1);
  });

  it("shows the newest order when another tab saved first", () => {
    const first = applyPageOrder(fresh(), { expectedRevision: 0, order: [page(1), page(0)] }, NOW).file;
    const late = applyPageOrder(first, { expectedRevision: 0, order: [page(0), page(1)] }, LATER);

    expect(late.result).toMatchObject({ ok: false, conflict: true, revision: 1 });
    expect(late.file).toBe(first);
  });

  it("refuses an order with no page left, or with a page from another file", () => {
    const file = fresh();

    expect(applyPageOrder(file, { expectedRevision: 0, order: [page(0, { hidden: true })] }).result).toEqual({ ok: false, reason: "Invalid page order." });
    expect(applyPageOrder(file, { expectedRevision: 0, order: [{ ...page(0), assetId: MARK }] }).result).toEqual({ ok: false, reason: "Invalid page order." });
    expect(applyPageOrder(file, { expectedRevision: -1, order: [page(0)] }).result.ok).toBe(false);
  });

  it("copies a page with the marks on it", () => {
    const file = withMark(0);
    const order = [page(0), page(COPY, { sourcePageIndex: 0 }), page(1)];
    const ids = [MARK_2];
    const copied = applyPageCopy(
      file,
      { expectedRevision: 0, order, copy: { floorId: FLOOR, contentPageIndex: 0, pageIndex: COPY } },
      () => ids.shift()!,
      LATER,
    );

    expect(copied.result).toMatchObject({ ok: true, revision: 1 });
    expect(copied.file.annotations.map((mark) => [mark.id, mark.pageIndex, mark.revision])).toEqual([
      [MARK, 0, 1],
      [MARK_2, COPY, 1],
    ]);
  });

  it("keeps the changes to the PDF's own marks on the copy", () => {
    const edit = {
      floorId: FLOOR, assetId: ASSET, sourceAssetId: ASSET, sourceId: "8R",
      box: { leftPct: 0.1, topPct: 0.2, widthPct: 0.3, heightPct: 0.4 },
      rotationDeg: 0, hidden: false, revision: 3, updatedAt: NOW,
    };
    const file = { ...withMark(0), importedEdits: [{ ...edit, pageIndex: 0 }, { ...edit, pageIndex: 1 }] };
    const copied = applyPageCopy(
      file,
      {
        expectedRevision: 0,
        order: [page(0), page(COPY, { sourcePageIndex: 0 }), page(1)],
        copy: { floorId: FLOOR, contentPageIndex: 0, pageIndex: COPY },
      },
      () => MARK_2,
      LATER,
    );

    expect(copied.file.importedEdits).toEqual([
      ...file.importedEdits,
      { ...edit, pageIndex: COPY, revision: 1, updatedAt: LATER },
    ]);
  });

  it("refuses a copy onto a page that already has marks", () => {
    const file = withMark(COPY);
    const copied = applyPageCopy(
      file,
      {
        expectedRevision: 0,
        order: [page(0), page(COPY, { sourcePageIndex: 0 })],
        copy: { floorId: FLOOR, contentPageIndex: 0, pageIndex: COPY },
      },
      () => MARK_2,
    );

    expect(copied.result).toEqual({ ok: false, reason: "Invalid page copy." });
    expect(copied.file).toBe(file);
  });
});

describe("layers of a no-account file", () => {
  it("keeps the layers and refuses a save made against an old copy", () => {
    const layers = { layers: [{ id: "base", name: "Base", visible: true }], pdfOpacity: 0.5 };
    const saved = applyLayers(fresh(), { expectedRevision: 0, layers }, LATER);

    expect(saved.result).toMatchObject({ ok: true, revision: 1 });
    expect(saved.file.layers?.pdfOpacity).toBe(0.5);

    const late = applyLayers(saved.file, { expectedRevision: 0, layers }, LATER);
    expect(late.result).toMatchObject({ ok: false, conflict: true, revision: 1 });
    expect(late.file).toBe(saved.file);
  });
});

it("keeps guest PDF paint across moves, a reopened file, stale edits, and an undo to the original", () => {
  const scope = { floorId: FLOOR, assetId: ASSET, sourceAssetId: ASSET, pageIndex: 0 };
  const edit = { sourceId: "8R", box: { leftPct: .1, topPct: .2, widthPct: .2, heightPct: .1 },
    expectedRevision: 0, rotationDeg: 0, hidden: false };
  const style = { color: "#fb3500", fillColor: "#123456", fillOpacity: .4, widthPx: 4 };
  const first = applyImportedEdits(fresh(), { ...scope, edits: [{ ...edit, style }] });
  expect(first.result).toMatchObject({ ok: true, edits: [{ style, revision: 1 }] });
  const reopened: DeviceWalkthrough = structuredClone(first.file);
  const details = deviceWalkthroughDetails(reopened, "blob:guest-file");
  expect(details.importedPdfAnnotationEditsByAssetPage?.[`${ASSET}:0`]).toMatchObject([{ style, revision: 1 }]);
  const moved = applyImportedEdits(reopened, { ...scope, edits: [{ ...edit, expectedRevision: 1, rotationDeg: 37 }] });
  expect(moved.result).toMatchObject({ ok: true, edits: [{ style, rotationDeg: 37, revision: 2 }] });
  const stale = applyImportedEdits(moved.file, { ...scope, edits: [{ ...edit, style: {} }] });
  expect(stale.result).toMatchObject({ ok: false, currentEdits: [{ revision: 2, edit: { style } }] });
  const cleared = applyImportedEdits(moved.file, { ...scope, edits: [{ ...edit, expectedRevision: 2, style: {} }] });
  expect(cleared.result).toMatchObject({ ok: true, edits: [{ revision: 3, style: {} }] });
});
