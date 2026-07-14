import { describe, expect, it } from "vitest";
import {
  OUTBOX_ENTRY_VERSION,
  classifyOutboxReplayError,
  createOutboxReplayError,
  decideOutboxMutationReplay,
  isDeletePayload,
  isOutboxEntity,
  isOutboxOperation,
  isOutboxRecoveryState,
  isSupportedOutboxVersion,
  isUploadPayload,
  planOutboxFailure,
  sanitizeOutboxErrorMessage,
  validateOutboxPayloadForOperation,
  type OutboxEntry,
} from "./outbox";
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
  { entity: "walkthrough", op: "insert", payload: makeWalkthrough(), version: OUTBOX_ENTRY_VERSION },
  { entity: "walkthrough", op: "update", payload: makeWalkthrough(), version: OUTBOX_ENTRY_VERSION },
  { entity: "walkthrough", op: "delete", payload: { id: "wt-1" }, version: OUTBOX_ENTRY_VERSION },
  { entity: "walkthrough", op: "upload", payload: uploadPayload, version: OUTBOX_ENTRY_VERSION },
  // Floor
  { entity: "floor", op: "insert", payload: makeFloor(), version: OUTBOX_ENTRY_VERSION },
  { entity: "floor", op: "update", payload: makeFloor(), version: OUTBOX_ENTRY_VERSION },
  { entity: "floor", op: "delete", payload: { id: "fl-1" }, version: OUTBOX_ENTRY_VERSION },
  { entity: "floor", op: "upload", payload: uploadPayload, version: OUTBOX_ENTRY_VERSION },
  // FloorAsset
  { entity: "floorAsset", op: "insert", payload: makeFloorAsset(), version: OUTBOX_ENTRY_VERSION },
  { entity: "floorAsset", op: "update", payload: makeFloorAsset(), version: OUTBOX_ENTRY_VERSION },
  { entity: "floorAsset", op: "delete", payload: { id: "fa-1" }, version: OUTBOX_ENTRY_VERSION },
  { entity: "floorAsset", op: "upload", payload: uploadPayload, version: OUTBOX_ENTRY_VERSION },
  // Node
  { entity: "nodes", op: "insert", payload: makeNode(), version: OUTBOX_ENTRY_VERSION },
  { entity: "nodes", op: "update", payload: makeNode(), version: OUTBOX_ENTRY_VERSION },
  { entity: "nodes", op: "delete", payload: { id: "n-1" }, version: OUTBOX_ENTRY_VERSION },
  { entity: "nodes", op: "upload", payload: uploadPayload, version: OUTBOX_ENTRY_VERSION },
  // NoteBlock
  { entity: "noteBlock", op: "insert", payload: makeNoteBlock(), version: OUTBOX_ENTRY_VERSION },
  { entity: "noteBlock", op: "update", payload: makeNoteBlock(), version: OUTBOX_ENTRY_VERSION },
  { entity: "noteBlock", op: "delete", payload: { id: "nb-1" }, version: OUTBOX_ENTRY_VERSION },
  { entity: "noteBlock", op: "upload", payload: uploadPayload, version: OUTBOX_ENTRY_VERSION },
  // MediaAsset
  { entity: "mediaAsset", op: "insert", payload: makeMediaAsset(), version: OUTBOX_ENTRY_VERSION },
  { entity: "mediaAsset", op: "update", payload: makeMediaAsset(), version: OUTBOX_ENTRY_VERSION },
  { entity: "mediaAsset", op: "delete", payload: { id: "m-1" }, version: OUTBOX_ENTRY_VERSION },
  { entity: "mediaAsset", op: "upload", payload: uploadPayload, version: OUTBOX_ENTRY_VERSION },
  // AudioRecording
  { entity: "audioRecording", op: "insert", payload: makeAudioRecording(), version: OUTBOX_ENTRY_VERSION },
  { entity: "audioRecording", op: "update", payload: makeAudioRecording(), version: OUTBOX_ENTRY_VERSION },
  { entity: "audioRecording", op: "delete", payload: { id: "ar-1" }, version: OUTBOX_ENTRY_VERSION },
  { entity: "audioRecording", op: "upload", payload: uploadPayload, version: OUTBOX_ENTRY_VERSION },
  // AudioRange
  { entity: "audioRange", op: "insert", payload: makeAudioRange(), version: OUTBOX_ENTRY_VERSION },
  { entity: "audioRange", op: "update", payload: makeAudioRange(), version: OUTBOX_ENTRY_VERSION },
  { entity: "audioRange", op: "delete", payload: { id: "arn-1" }, version: OUTBOX_ENTRY_VERSION },
  { entity: "audioRange", op: "upload", payload: uploadPayload, version: OUTBOX_ENTRY_VERSION },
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

  it("validates supported entities, operations, and version", () => {
    expect(isOutboxEntity("mediaAsset")).toBe(true);
    expect(isOutboxEntity("media_assets")).toBe(false);
    expect(isOutboxOperation("delete")).toBe(true);
    expect(isOutboxOperation("patch")).toBe(false);
    expect(isSupportedOutboxVersion(OUTBOX_ENTRY_VERSION)).toBe(true);
    expect(isSupportedOutboxVersion(2)).toBe(false);
  });

  it("validates operation-specific payload contracts", () => {
    expect(isDeletePayload({ id: "n-1" })).toBe(true);
    expect(isUploadPayload(uploadPayload)).toBe(true);
    expect(isUploadPayload({ id: "x-1", localPath: "/tmp/x" })).toBe(false);

    for (const entry of ALL_ENTRIES) {
      expect(validateOutboxPayloadForOperation(entry.op, entry.payload)).toEqual({
        valid: true,
      });
    }
  });

  it("rejects malformed payloads for each operation", () => {
    expect(validateOutboxPayloadForOperation("insert", null)).toMatchObject({
      valid: false,
    });
    expect(validateOutboxPayloadForOperation("update", { title: "Missing id" })).toMatchObject({
      valid: false,
    });
    expect(validateOutboxPayloadForOperation("delete", { id: "" })).toMatchObject({
      valid: false,
    });
    expect(validateOutboxPayloadForOperation("upload", { id: "x-1" })).toMatchObject({
      valid: false,
    });
  });

  it("plans retrying failures with capped exponential backoff", () => {
    const now = new Date("2026-05-30T00:00:00.000Z");

    expect(isOutboxRecoveryState("retrying")).toBe(true);
    expect(isOutboxRecoveryState("failed")).toBe(false);

    const firstFailure = planOutboxFailure({
      error: new Error("Network request failed"),
      previousAttempts: 0,
      now,
      baseDelayMs: 1_000,
      maxDelayMs: 10_000,
      maxAttempts: 4,
    });
    expect(firstFailure).toMatchObject({
      attempts: 1,
      code: "transient_error",
      state: "retrying",
      terminal: false,
    });
    expect(firstFailure.nextAttemptAt).toBe("2026-05-30T00:00:01.000Z");

    const thirdFailure = planOutboxFailure({
      error: new Error("Network request failed"),
      previousAttempts: 2,
      now,
      baseDelayMs: 1_000,
      maxDelayMs: 3_000,
      maxAttempts: 4,
    });
    expect(thirdFailure.nextAttemptAt).toBe("2026-05-30T00:00:03.000Z");
  });

  it("dead-letters terminal replay failures without scheduling another attempt", () => {
    const plan = planOutboxFailure({
      error: createOutboxReplayError(
        "unsupported_version",
        "Unsupported outbox version: 99",
      ),
      previousAttempts: 3,
      now: new Date("2026-05-30T00:00:00.000Z"),
    });

    expect(plan).toMatchObject({
      attempts: 4,
      code: "unsupported_version",
      state: "dead_letter",
      terminal: true,
      nextAttemptAt: null,
    });
  });

  it("persists optimistic concurrency conflicts as inspectable dead letters", () => {
    expect(
      planOutboxFailure({
        error: createOutboxReplayError(
          "conflict",
          "Remote row changed after this offline edit was based.",
        ),
        previousAttempts: 0,
      }),
    ).toMatchObject({
      code: "conflict",
      state: "dead_letter",
      terminal: true,
      nextAttemptAt: null,
    });
  });

  it("decides local-newer, server-newer, duplicate, and tombstone replay", () => {
    expect(
      decideOutboxMutationReplay({
        operation: "update",
        baseUpdatedAt: "2026-07-14T10:00:00.000Z",
        remoteUpdatedAt: "2026-07-14T10:00:00.000Z",
        remoteDeletedAt: null,
        mutationAlreadyApplied: false,
      }),
    ).toBe("apply");
    expect(
      decideOutboxMutationReplay({
        operation: "update",
        baseUpdatedAt: "2026-07-14T10:00:00.000Z",
        remoteUpdatedAt: "2026-07-14T10:05:00.000Z",
        remoteDeletedAt: null,
        mutationAlreadyApplied: false,
      }),
    ).toBe("conflict");
    expect(
      decideOutboxMutationReplay({
        operation: "update",
        baseUpdatedAt: "2026-07-14T10:00:00.000Z",
        remoteUpdatedAt: "2026-07-14T10:05:00.000Z",
        remoteDeletedAt: null,
        mutationAlreadyApplied: true,
      }),
    ).toBe("accept_duplicate");
    expect(
      decideOutboxMutationReplay({
        operation: "delete",
        baseUpdatedAt: "2026-07-14T10:00:00.000Z",
        remoteUpdatedAt: "2026-07-14T10:05:00.000Z",
        remoteDeletedAt: "2026-07-14T10:05:00.000Z",
        mutationAlreadyApplied: false,
      }),
    ).toBe("accept_duplicate");
  });

  it("dead-letters transient failures after the configured attempt ceiling", () => {
    const plan = planOutboxFailure({
      error: new Error("Storage service returned 503"),
      previousAttempts: 2,
      maxAttempts: 3,
      now: new Date("2026-05-30T00:00:00.000Z"),
    });

    expect(plan).toMatchObject({
      attempts: 3,
      code: "max_attempts_exceeded",
      state: "dead_letter",
      terminal: true,
      nextAttemptAt: null,
    });
  });

  it("classifies malformed and unsupported replay errors as terminal", () => {
    expect(
      classifyOutboxReplayError(new Error("Unsupported outbox action: patch")),
    ).toMatchObject({ code: "unsupported_action", terminal: true });
    expect(
      classifyOutboxReplayError(
        new Error("Outbox payload id a does not match queued entity_id b"),
      ),
    ).toMatchObject({ code: "payload_mismatch", terminal: true });
    expect(
      classifyOutboxReplayError(
        new Error("upload outbox payload must include string id"),
      ),
    ).toMatchObject({ code: "malformed_payload", terminal: true });
  });

  it("sanitizes persisted outbox error messages", () => {
    expect(
      sanitizeOutboxErrorMessage(
        "failed with https://example.com/signed?token=abc and eyJaaaaaaaaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbb.cccccccccccccccccccccccc",
      ),
    ).toBe("failed with [url] and [token]");
  });
});
