// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import { newDeviceWalkthrough } from "./model";

vi.mock("@/app/actions/annotation-actions", () => ({ createAnnotationAction: vi.fn(), mutateSavedAnnotationsAction: vi.fn() }));

const FLOOR = "44444444-4444-4444-8444-444444444444";
const ASSET = "55555555-5555-4555-8555-555555555555";
const MARK = "33333333-3333-4333-8333-333333333333";
const stroke = { points: [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.3, yPct: 0.4 }], color: "#111111", opacity: 1, widthPx: 2 };
const waiting = () => Object.keys(localStorage).filter((key) => key.startsWith("walkthru:pending-device-marks:"));

let id = "";

/** The app as a freshly loaded page has it. */
async function page() {
  vi.resetModules();
  const [store, saves, leaving, registry] = await Promise.all([
    import("./store"),
    import("./annotation-saves"),
    import("./leaving-marks"),
    import("./registry"),
  ]);
  registry.markDeviceWalkthrough(id);
  return { ...store, ...saves, ...leaving };
}

const create = () => ({
  walkthroughId: id,
  mutationId: crypto.randomUUID(),
  operations: [{ type: "create", annotationId: MARK, floorId: FLOOR, pageIndex: 0, kind: "pen", stroke }],
});
const widen = (revision: number) => ({
  walkthroughId: id,
  mutationId: crypto.randomUUID(),
  operations: [{ type: "update", annotationId: MARK, expectedRevision: revision, stroke: { ...stroke, widthPx: 9 } }],
});

beforeEach(async () => {
  localStorage.clear();
  id = crypto.randomUUID();
  const file = newDeviceWalkthrough({ id, floorId: FLOOR, assetId: ASSET, filename: "Plan.pdf", size: 4 });
  await (await page()).addDeviceWalkthrough(file, new Uint8Array([37]).buffer);
});

it("puts in what a closed page left behind, in order and once", async () => {
  const closing = await page();
  closing.keepLeavingMarks(id, create());
  closing.keepLeavingMarks(id, widen(1));

  const next = await page();
  const marks = (await next.readDeviceWalkthrough(id))?.annotations;
  expect(marks?.map((mark) => [mark.id, mark.stroke.widthPx, mark.revision])).toEqual([[MARK, 9, 2]]);
  expect(waiting()).toEqual([]);
  expect((await next.listDeviceWalkthroughs())[0]?.annotations).toHaveLength(1);
});

it("changes nothing for one that reached the file after all", async () => {
  const closing = await page();
  const made = create();
  expect((await closing.mutateSavedAnnotationsAction(made)).ok).toBe(true);
  expect(waiting()).toEqual([]);
  closing.keepLeavingMarks(id, made);

  const next = await page();
  expect((await next.readDeviceWalkthrough(id))?.annotations.map((mark) => mark.revision)).toEqual([1]);
  expect(waiting()).toEqual([]);
});

it("keeps a change at once, and answers as saved when another tab put it in first", async () => {
  const here = await page();
  const saving = here.mutateSavedAnnotationsAction(create());
  expect(waiting()).toHaveLength(1);
  const other = await page();
  const [saved, seen] = await Promise.all([saving, other.readDeviceWalkthrough(id)]);
  expect(saved).toMatchObject({ ok: true, annotations: [{ id: MARK, revision: 1 }] });
  expect(seen?.annotations.length ?? 0).toBeLessThanOrEqual(1);
  expect((await other.readDeviceWalkthrough(id))?.annotations).toHaveLength(1);
  expect(waiting()).toEqual([]);
});

it("takes the left ones away with the file", async () => {
  (await page()).keepLeavingMarks(id, create());
  await (await page()).removeDeviceWalkthrough(id);
  expect(waiting()).toEqual([]);
});
