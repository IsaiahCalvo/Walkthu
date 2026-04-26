import { describe, expect, it } from "vitest";
import type { OutboxEntry } from "./outbox";
import type {
  Walkthrough,
  Floor,
  FloorAsset,
  Node,
  NoteBlock,
  MediaAsset,
  AudioRecording,
  AudioRange,
  IsoTimestamp,
} from "./types";

function assertNever(x: never): never {
  throw new Error(`Unreachable outbox variant: ${JSON.stringify(x)}`);
}

const ts: IsoTimestamp = "2026-04-25T00:00:00.000Z";

const baseSyncable = {
  ownerId: "owner-1",
  walkthroughId: "wt-1",
  clientId: "client-1",
  version: 1,
  createdAt: ts,
  updatedAt: ts,
  deletedAt: null,
};

function makeWalkthrough(): Walkthrough {
  return { ...baseSyncable, id: "wt-1", name: "Test", address: null, status: "draft" };
}
function makeFloor(): Floor {
  return { ...baseSyncable, id: "fl-1", name: "Floor 1", levelIndex: 0, activeAssetId: null };
}
function makeFloorAsset(): FloorAsset {
  return {
    ...baseSyncable, id: "fa-1", floorId: "fl-1", kind: "source", format: "pdf",
    storagePath: "wt-1/floor-1.pdf", originalFilename: "floor-1.pdf",
    width: null, height: null, sourceAssetId: null,
  };
}
function makeNode(): Node {
  return {
    ...baseSyncable, id: "n-1", floorId: "fl-1", nodeTypeId: null,
    title: "Pin 1", pageIndex: 0, xPct: 0.5, yPct: 0.5,
  };
}
function makeNoteBlock(): NoteBlock {
  return {
    ...baseSyncable, id: "nb-1", floorId: null, nodeId: null,
    inputKind: "typed", text: "hello", drawingPath: null,
  };
}
function makeMediaAsset(): MediaAsset {
  return {
    ...baseSyncable, id: "m-1", floorId: null, nodeId: null,
    kind: "photo", storagePath: "wt-1/m-1.jpg", localPath: null,
    capturedAtMs: 0, audioStartMs: null, audioEndMs: null, durationMs: null,
  };
}
function makeAudioRecording(): AudioRecording {
  return {
    ...baseSyncable, id: "ar-1", storagePath: "wt-1/audio.m4a",
    localPath: null, durationMs: null, startedAt: ts, endedAt: null,
  };
}
function makeAudioRange(): AudioRange {
  return {
    id: "arn-1", walkthroughId: "wt-1", recordingId: "ar-1",
    nodeId: null, mediaAssetId: null, startMs: 0, endMs: 1000, durationMs: 1000,
  };
}

const uploadPayload = { id: "x-1", localPath: "/tmp/x", storagePath: "x.bin" };

const ALL_ENTRIES: OutboxEntry[] = [
  // Walkthrough
  { entity: "walkthrough", op: "insert", payload: makeWalkthrough(), version: 1 },
  { entity: "walkthrough", op: "update", payload: makeWalkthrough(), version: 1 },
  { entity: "walkthrough", op: "delete", payload: { id: "wt-1" }, version: 1 },
  { entity: "walkthrough", op: "upload", payload: uploadPayload, version: 1 },
  // Floor
  { entity: "floor", op: "insert", payload: makeFloor(), version: 1 },
  { entity: "floor", op: "update", payload: makeFloor(), version: 1 },
  { entity: "floor", op: "delete", payload: { id: "fl-1" }, version: 1 },
  { entity: "floor", op: "upload", payload: uploadPayload, version: 1 },
  // FloorAsset
  { entity: "floorAsset", op: "insert", payload: makeFloorAsset(), version: 1 },
  { entity: "floorAsset", op: "update", payload: makeFloorAsset(), version: 1 },
  { entity: "floorAsset", op: "delete", payload: { id: "fa-1" }, version: 1 },
  { entity: "floorAsset", op: "upload", payload: uploadPayload, version: 1 },
  // Node
  { entity: "nodes", op: "insert", payload: makeNode(), version: 1 },
  { entity: "nodes", op: "update", payload: makeNode(), version: 1 },
  { entity: "nodes", op: "delete", payload: { id: "n-1" }, version: 1 },
  { entity: "nodes", op: "upload", payload: uploadPayload, version: 1 },
  // NoteBlock
  { entity: "noteBlock", op: "insert", payload: makeNoteBlock(), version: 1 },
  { entity: "noteBlock", op: "update", payload: makeNoteBlock(), version: 1 },
  { entity: "noteBlock", op: "delete", payload: { id: "nb-1" }, version: 1 },
  { entity: "noteBlock", op: "upload", payload: uploadPayload, version: 1 },
  // MediaAsset
  { entity: "mediaAsset", op: "insert", payload: makeMediaAsset(), version: 1 },
  { entity: "mediaAsset", op: "update", payload: makeMediaAsset(), version: 1 },
  { entity: "mediaAsset", op: "delete", payload: { id: "m-1" }, version: 1 },
  { entity: "mediaAsset", op: "upload", payload: uploadPayload, version: 1 },
  // AudioRecording
  { entity: "audioRecording", op: "insert", payload: makeAudioRecording(), version: 1 },
  { entity: "audioRecording", op: "update", payload: makeAudioRecording(), version: 1 },
  { entity: "audioRecording", op: "delete", payload: { id: "ar-1" }, version: 1 },
  { entity: "audioRecording", op: "upload", payload: uploadPayload, version: 1 },
  // AudioRange
  { entity: "audioRange", op: "insert", payload: makeAudioRange(), version: 1 },
  { entity: "audioRange", op: "update", payload: makeAudioRange(), version: 1 },
  { entity: "audioRange", op: "delete", payload: { id: "arn-1" }, version: 1 },
  { entity: "audioRange", op: "upload", payload: uploadPayload, version: 1 },
];

function describeEntry(e: OutboxEntry): string {
  switch (e.entity) {
    case "walkthrough":    return `walkthrough/${e.op}`;
    case "floor":          return `floor/${e.op}`;
    case "floorAsset":     return `floorAsset/${e.op}`;
    case "nodes":          return `nodes/${e.op}`;
    case "noteBlock":      return `noteBlock/${e.op}`;
    case "mediaAsset":     return `mediaAsset/${e.op}`;
    case "audioRecording": return `audioRecording/${e.op}`;
    case "audioRange":     return `audioRange/${e.op}`;
    default:               return assertNever(e);
  }
}

describe("typed outbox", () => {
  it("describes all 32 variants without throwing", () => {
    expect(ALL_ENTRIES.length).toBe(32);
    for (const entry of ALL_ENTRIES) {
      expect(describeEntry(entry)).toMatch(/^[a-zA-Z]+\/(insert|update|delete|upload)$/);
    }
  });

  it("covers every (entity, op) pair exactly once", () => {
    const seen = new Set<string>();
    for (const entry of ALL_ENTRIES) {
      const key = `${entry.entity}/${entry.op}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    expect(seen.size).toBe(32);
  });

  it("round-trips every variant through JSON.parse(JSON.stringify(entry))", () => {
    for (const entry of ALL_ENTRIES) {
      const round = JSON.parse(JSON.stringify(entry));
      expect(round).toEqual(entry);
    }
  });

  it("preserves top-level version through serialize", () => {
    for (const entry of ALL_ENTRIES) {
      const round = JSON.parse(JSON.stringify(entry));
      expect(round.version).toBe(entry.version);
      expect(typeof round.version).toBe("number");
    }
  });

  it("allows outbox version to differ from payload.version (D-08 dual-version)", () => {
    const node = makeNode();
    const entry = {
      entity: "nodes" as const,
      op: "update" as const,
      payload: { ...node, version: 7 },
      version: 5,
    };
    expect(entry.version).not.toBe(entry.payload.version);
  });

  it("assertNever throws if called at runtime (sanity check on the helper itself)", () => {
    expect(() => assertNever("oops" as never)).toThrow(Error);
  });

  it("documentation: removing a case from describeEntry causes a TS compile error", () => {
    expect(true).toBe(true);
  });
});
