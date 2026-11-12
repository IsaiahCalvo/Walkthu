import { describe, expect, it } from "vitest";
import type {
  FloorRecord,
  MediaRecord,
  NodeRecord,
  NoteRecord,
} from "@/lib/walkthroughs";
import {
  bucketPinLayerNodesByPage,
  buildPinLayerPages,
  getPinLayerPageNodes,
  getNodeContentDetails,
  mergeEffectiveNodeMedia,
  mergeEffectiveNodes,
  pinLayerPageKey,
} from "./pin-layer-model";

const node = (overrides: Partial<NodeRecord> = {}): NodeRecord => ({
  id: "node-1",
  floor_id: "floor-1",
  title: "Node 1",
  pageIndex: 0,
  xPct: 0.25,
  yPct: 0.5,
  updated_at: "2026-01-01",
  nodeTypeId: null,
  created_during_recording_id: null,
  ...overrides,
});

const media = (
  id: string,
  kind: MediaRecord["kind"],
  nodeId = "node-1",
): MediaRecord => ({
  id,
  kind,
  node_id: nodeId,
  captured_at_ms: 0,
  storage_path: `${id}.bin`,
  signedUrl: null,
});

const note = (text: string | null): NoteRecord => ({
  id: "note-1",
  node_id: "node-1",
  floor_id: null,
  walkthrough_id: "walkthrough-1",
  input_kind: "tiptap",
  text,
  updated_at: "2026-01-01",
});

const nonEmptyNote = JSON.stringify({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "saved note" }] }],
});

describe("pin layer model", () => {
  it("builds a page target for every floor page and defaults to one page", () => {
    const floors: FloorRecord[] = [
      { id: "floor-1", name: "One", level_index: 0, active_asset_id: null, floor_assets: [] },
      { id: "floor-2", name: "Two", level_index: 1, active_asset_id: null, floor_assets: [] },
    ];

    expect(buildPinLayerPages(floors, { "floor-1": 2 })).toEqual([
      { floorId: "floor-1", pageIndex: 0 },
      { floorId: "floor-1", pageIndex: 1 },
      { floorId: "floor-2", pageIndex: 0 },
    ]);
  });

  it("buckets nodes by floor/page once for page-scoped overlay rendering", () => {
    const pageZeroNode = node({ id: "node-1", floor_id: "floor-1", pageIndex: 0 });
    const pageOneNode = node({ id: "node-2", floor_id: "floor-1", pageIndex: 1 });
    const otherFloorNode = node({ id: "node-3", floor_id: "floor-2", pageIndex: 0 });
    const buckets = bucketPinLayerNodesByPage([
      pageZeroNode,
      pageOneNode,
      otherFloorNode,
    ]);

    expect(pinLayerPageKey({ floorId: "floor-1", pageIndex: 1 })).toBe("floor-1:1");
    expect(getPinLayerPageNodes(buckets, { floorId: "floor-1", pageIndex: 0 })).toEqual([
      pageZeroNode,
    ]);
    expect(getPinLayerPageNodes(buckets, { floorId: "floor-1", pageIndex: 1 })).toEqual([
      pageOneNode,
    ]);
    expect(getPinLayerPageNodes(buckets, { floorId: "floor-2", pageIndex: 0 })).toEqual([
      otherFloorNode,
    ]);
    expect(getPinLayerPageNodes(buckets, { floorId: "floor-2", pageIndex: 1 })).toEqual([]);
  });

  it("returns server nodes unchanged when there are no optimistic changes", () => {
    const nodes = [node()];

    expect(
      mergeEffectiveNodes({
        nodes,
        optimisticNodes: new Map(),
        optimisticTitles: new Map(),
        deletedNodeIds: new Set(),
      }),
    ).toBe(nodes);
  });

  it("applies title overrides, tombstones, and non-duplicate optimistic nodes", () => {
    const serverNodes = [node({ id: "node-1" }), node({ id: "deleted" })];
    const optimisticNode = node({ id: "temp-1", title: "Temporary" });

    expect(
      mergeEffectiveNodes({
        nodes: serverNodes,
        optimisticNodes: new Map([
          ["temp-1", optimisticNode],
          ["node-1", node({ id: "node-1", title: "Duplicate" })],
        ]),
        optimisticTitles: new Map([
          ["node-1", "Renamed"],
          ["temp-1", "Draft title"],
        ]),
        deletedNodeIds: new Set(["deleted"]),
      }),
    ).toEqual([
      node({ id: "node-1", title: "Renamed" }),
      node({ id: "temp-1", title: "Draft title" }),
    ]);
  });

  it("applies node type changes and keeps everything else about the node", () => {
    const serverNodes = [
      node({ id: "node-1", nodeTypeId: "camera", title: "Lobby" }),
      node({ id: "node-2", nodeTypeId: null }),
    ];

    expect(
      mergeEffectiveNodes({
        nodes: serverNodes,
        optimisticNodes: new Map(),
        optimisticTitles: new Map(),
        optimisticNodeTypeIds: new Map([
          ["node-1", null],
          ["node-2", "door"],
        ]),
        deletedNodeIds: new Set(),
      }),
    ).toEqual([
      node({ id: "node-1", nodeTypeId: null, title: "Lobby" }),
      node({ id: "node-2", nodeTypeId: "door" }),
    ]);
  });

  it("merges confirmed media by carousel kind and respects tombstones", () => {
    const nodeMedia = {
      "node-1": [media("photo-1", "photo"), media("deleted-photo", "photo")],
    };
    const confirmedMedia = new Map<string, MediaRecord[]>([
      ["node-1", [media("photo-1", "photo"), media("audio-1", "audio")]],
      ["node-2", [media("video-1", "video", "node-2")]],
    ]);

    expect(
      mergeEffectiveNodeMedia({
        nodeMedia,
        confirmedMedia,
        deletedMediaIds: new Set(["deleted-photo"]),
        kind: "media",
      }),
    ).toEqual({
      "node-1": [media("photo-1", "photo")],
      "node-2": [media("video-1", "video", "node-2")],
    });

    expect(
      mergeEffectiveNodeMedia({
        nodeMedia: {},
        confirmedMedia,
        deletedMediaIds: new Set(),
        kind: "audio",
      }),
    ).toEqual({
      "node-1": [media("audio-1", "audio")],
    });
  });

  it("summarizes effective note, audio, and media content for smart delete", () => {
    expect(
      getNodeContentDetails({
        pinId: "node-1",
        nodeMedia: { "node-1": [media("deleted-photo", "photo")] },
        nodeAudio: { "node-1": [media("audio-1", "audio")] },
        nodeNotes: { "node-1": note(null) },
        nodeContentAuditComplete: true,
        confirmedMedia: new Map([["node-1", [media("video-1", "video")]]]),
        deletedMediaIds: new Set(["deleted-photo"]),
        recentNoteText: new Map([["node-1", nonEmptyNote]]),
      }),
    ).toEqual({
      hasContent: true,
      attachedContent: ["notes", "1 audio file", "1 media item"],
    });
  });

  it("does not treat audited server content as empty before full hydration", () => {
    expect(
      getNodeContentDetails({
        pinId: "node-1",
        nodeMedia: {},
        nodeAudio: {},
        nodeNotes: {},
        nodeContentAuditComplete: true,
        nodeContentAudit: {
          "node-1": { mediaCount: 1, audioCount: 1, hasNotes: true },
        },
        confirmedMedia: new Map(),
        deletedMediaIds: new Set(),
        recentNoteText: new Map(),
      }),
    ).toEqual({
      hasContent: true,
      attachedContent: ["notes", "1 audio file", "1 media item"],
    });
  });

  it("requires confirmation when content-audit completeness is unknown", () => {
    expect(
      getNodeContentDetails({
        pinId: "node-1",
        nodeMedia: {},
        nodeAudio: {},
        nodeNotes: {},
        nodeContentAudit: {},
        nodeContentAuditComplete: false,
        confirmedMedia: new Map(),
        deletedMediaIds: new Set(),
        recentNoteText: new Map(),
      }),
    ).toEqual({
      hasContent: true,
      attachedContent: ["content that hasn’t finished loading"],
    });
  });
});
