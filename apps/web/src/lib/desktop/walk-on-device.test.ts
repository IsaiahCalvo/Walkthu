// @vitest-environment jsdom
import "fake-indexeddb/auto";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInputFor, keepPendingNode, listPendingNodes } from "@/components/viewer/pin-layer/node-outbox";
import { queueNodeChange } from "@/components/viewer/pin-layer/node-change-outbox";
import { draftKey, writeDraft } from "@/components/viewer/pin-layer/pin-draft-persistence";
import { keepPendingMark, keepPendingMarkChange, type PendingMark } from "@/components/viewer/stroke-layer/stroke-outbox";
import { dropPendingMedia, keepPendingMedia } from "@/lib/pending-media";
import type { AnnotationRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { answerKey, fileKey, keepJson, namesPath, openKept } from "./kept-store";
import { deviceWalkFile, walkOnDevice } from "./walk-on-device";

const W = "w1";
const path = `/api/walkthroughs/${W}`;
const mark = (id: string, color = "red") =>
  ({ id, floor_id: "f1", pageIndex: 0, kind: "pen", revision: 1, updated_at: "", stroke: { color } }) as unknown as AnnotationRecord;
const node = (id: string, title: string) =>
  ({ id, title, floor_id: "f1", nodeTypeId: null, pageIndex: 0, xPct: 0.1, yPct: 0.1, updated_at: "" });
const details = {
  id: W, name: "School", address: null, pageOrder: [], pageLocations: [], transcripts: [], audioRanges: [], nodeTypes: [],
  floors: [{ id: "f1", name: "Level 1", level_index: 0, active_asset_id: null, floor_assets: [] }],
  nodes: [node("n1", "Camera 1"), node("n2", "Camera 2")],
  nodeNotes: {}, walkthroughNotes: null, nodeMedia: {}, nodeAudio: {}, annotationsByPage: {},
} as unknown as WalkthroughDetails;

beforeEach(async () => {
  const kept = new Map<string, Response>();
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async (key: string) => kept.get(key)?.clone(),
      put: async (key: string, value: Response) => void kept.set(key, value),
    }),
  });
  const cache = await openKept();
  await keepJson(cache, answerKey(`${path}/details?level=full`), { details });
  await keepJson(cache, answerKey(`${path}/annotations/all`), { annotationsByPage: { "f1:0": [mark("m1"), mark("m2")] } });
  await cache.put(fileKey("plan.pdf"), new Response("plan"));
});
afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("a walk read from this device", () => {
  it("has what was made since and hasn't been sent", async () => {
    keepPendingNode({
      tempId: "optimistic-3", clientId: "c3", walkthroughId: W, floorId: "f1", pageIndex: 0, xPct: 0.5, yPct: 0.5,
      nodeTypeId: null, title: "Camera 3", placedAt: "2026-12-29T00:00:00.000Z",
    });
    queueNodeChange(W, "n1", { fields: { xPct: 0.9 } });
    queueNodeChange(W, "n2", { deleted: true });
    writeDraft(draftKey.node(W, "n1", "notes"), "Behind the door");
    keepPendingMark(W, { tempId: "t3", input: { walkthroughId: W, annotationId: "a3", mutationId: "x3" }, record: mark("t3") } as unknown as PendingMark);
    keepPendingMarkChange(W, {
      mutationId: "x", operations: [],
      patches: [{ annotationId: "m1", stroke: { color: "blue" }, revision: 2 }, { annotationId: "m2" }],
    } as never);
    await keepPendingMedia({ localId: "p1", walkthroughId: W, nodeId: "n1", kind: "photo", file: new File(["door"], "door.jpg") });
    await keepPendingMedia({ localId: "a1", walkthroughId: W, nodeId: "n1", kind: "audio", file: new File(["said"], "said.webm") });

    const { walk, file } = (await walkOnDevice(W))!;
    expect(walk.nodes.map(({ id, xPct }) => [id, xPct])).toEqual([["n1", 0.9], ["optimistic-3", 0.5]]);
    expect(walk.nodeNotes.n1.text).toBe("Behind the door");
    expect(walk.annotationsByPage["f1:0"].map(({ id, stroke }) => [id, (stroke as { color: string }).color])).toEqual([["m1", "blue"], ["t3", "red"]]);
    expect(await (await file(walk.nodeMedia.n1[0].storage_path))!.text()).toBe("door");
    expect(walk.nodeAudio.n1).toHaveLength(1);
    expect(await (await file("plan.pdf"))!.text()).toBe("plan");
    expect(await file("other.pdf")).toBeNull();

    const csv = await (await deviceWalkFile(W, "node-list"))!.text();
    expect(csv).toContain("Camera 3");
    expect(csv).toContain("Behind the door");
    expect(csv).not.toContain("Camera 2");
    await dropPendingMedia("p1");
    await dropPendingMedia("a1");
  });

  it("names a new Node and mark in a job file as the server will", async () => {
    const camera = { id: "camera", name: "Camera", color: "#f00", icon: null };
    await keepJson(await openKept(), answerKey(`${path}/details?level=full`), {
      details: {
        ...details, nodeTypes: [camera],
        floors: [{ ...details.floors[0], active_asset_id: "p1", floor_assets: [{ id: "p1", kind: "plan", format: "pdf", storage_path: "plan.pdf", original_filename: "plan.pdf" }] }],
      },
    });
    const pdf = await PDFDocument.create();
    pdf.addPage([200, 100]);
    await (await openKept()).put(fileKey("plan.pdf"), new Response(new Uint8Array(await pdf.save())));
    const clientId = "5f0c1a52-7d0e-4c0a-9a3e-0b1c2d3e4f50";
    keepPendingNode({
      tempId: "optimistic-3", clientId, walkthroughId: W, floorId: "f1", pageIndex: 0, xPct: 0.5, yPct: 0.5,
      nodeTypeId: "camera", title: "Camera 3", placedAt: "2026-12-29T00:00:00.000Z",
    });
    const points = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.2 }];
    const line = { points, geometry: { type: "centerline", segments: [points] }, color: "#ff0000", opacity: 1, widthPx: 2, shape: { kind: "line" } };
    keepPendingMark(W, { tempId: "optimistic-a3", input: { walkthroughId: W, annotationId: "a3", mutationId: "x3" }, record: { ...mark("optimistic-a3"), updated_at: "2026-12-29T00:00:00.000Z", stroke: line } } as unknown as PendingMark);
    expect(createInputFor(listPendingNodes(W)[0]!)).not.toHaveProperty("sharedIdIsOut");

    const zip = await JSZip.loadAsync(await (await deviceWalkFile(W, "kvjob"))!.arrayBuffer());
    const text = await zip.file("package.json")!.async("string");
    expect(text).toContain(clientId);
    expect(text).toContain('"a3"');
    expect(text).not.toContain("optimistic-");
    expect(createInputFor(listPendingNodes(W)[0]!)).toMatchObject({ clientId, sharedIdIsOut: true });
  });

  it("knows a photo, a page and a mark by the names other apps have for them", async () => {
    const camera = { id: "camera", name: "Camera", color: "#f00", icon: null };
    const device = (id: string, title: string, suiteDeviceId = id) => ({ ...node(id, title), nodeTypeId: "camera", suiteDeviceId });
    const photo = (id: string) => ({ id, kind: "photo", node_id: "n1", captured_at_ms: 1, storage_path: `${id}.jpg` });
    const points = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.2, yPct: 0.2 }];
    const line = { points, geometry: { type: "centerline", segments: [points] }, color: "#ff0000", opacity: 1, widthPx: 2, shape: { kind: "line" } };
    const cache = await openKept();
    await keepJson(cache, answerKey(`${path}/details?level=full`), {
      details: {
        ...details, nodeTypes: [camera], nodes: [device("n1", "Camera 1", "first-1"), device("n2", "Camera 2", "first-2"), device("n3", "Camera 3", "first-2")],
        nodeMedia: { n1: [photo("p-own"), photo("p-brought")] },
        floors: [{ ...details.floors[0], active_asset_id: "p1", floor_assets: [{ id: "p1", kind: "plan", format: "pdf", storage_path: "plan.pdf", original_filename: "plan.pdf" }] }],
      },
    });
    await keepJson(cache, answerKey(`${path}/annotations/all`), { annotationsByPage: { "f1:0": [{ ...mark("m2"), updated_at: "2026-12-29T00:00:00.000Z", stroke: line }] } });
    await keepJson(cache, answerKey(namesPath(W)), { names: {
      copiedFrom: "w0", floors: { f1: { clientId: 'job-page:["plot","j1","s1"]', copiedFrom: "f0" } }, marks: { m2: "m0" }, media: { "p-brought": "job:photo-1" },
      nodes: { n1: { copiedFrom: "first-1" }, n2: { copiedFrom: "first-2", createdAt: "2026-12-01" }, n3: { createdAt: "2026-12-02" } }, categories: { camera: "entry" }, goneNodes: [],
    } });
    const pdf = await PDFDocument.create();
    pdf.addPage([200, 100]);
    await cache.put(fileKey("plan.pdf"), new Response(new Uint8Array(await pdf.save())));
    for (const id of ["p-own", "p-brought"]) await cache.put(fileKey(`${id}.jpg`), new Response(id));
    // Deleted with no internet: its copy doesn't take its name, as in the server's file.
    queueNodeChange(W, "n2", { deleted: true });

    const zip = await JSZip.loadAsync(await (await deviceWalkFile(W, "kvjob"))!.arrayBuffer());
    const job = JSON.parse(await zip.file("package.json")!.async("string"));
    expect(job.job).toMatchObject({ copiedFrom: "w0", gone: ["first-2"] });
    expect(job.items.map((item: { suiteId: string }) => item.suiteId)).toEqual(["first-1", "n3"]);
    expect(job.pages[0].cameFrom).toEqual({ app: "plot", jobId: "j1", nativeId: "s1" });
    expect(job.items[0].mediaIds).toEqual(["p-own", "photo-1"]);
    expect(JSON.stringify(job)).toContain('"m0"');
    expect(JSON.stringify(job)).toContain('"entry"');
  });

  it("isn't there when the walk, or its marks, aren't kept", async () => {
    expect(await walkOnDevice("w2")).toBeNull();
    expect(await deviceWalkFile("w2", "node-list")).toBeNull();
    await keepJson(await openKept(), answerKey("/api/walkthroughs/w2/details?level=full"), { details: { ...details, id: "w2" } });
    expect(await walkOnDevice("w2")).toBeNull();
  });
});
