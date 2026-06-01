import { describe, expect, it } from "vitest";
import {
  buildOutboxReplayPlan,
  normalizeOutboxVersion,
  outboxReplayTableForEntity,
  parseOutboxAction,
} from "./outboxOperations";

describe("mobile outbox replay planning", () => {
  it("normalizes missing versions and rejects unsupported versions", () => {
    expect(normalizeOutboxVersion(undefined)).toBe(1);
    expect(normalizeOutboxVersion(null)).toBe(1);
    expect(normalizeOutboxVersion(1)).toBe(1);
    expect(() => normalizeOutboxVersion(2)).toThrow("Unsupported outbox version");
  });

  it("parses supported actions and rejects unknown actions", () => {
    expect(parseOutboxAction("insert")).toBe("insert");
    expect(parseOutboxAction("update")).toBe("update");
    expect(parseOutboxAction("delete")).toBe("delete");
    expect(parseOutboxAction("upload")).toBe("upload");
    expect(() => parseOutboxAction("patch")).toThrow("Unsupported outbox action");
  });

  it("maps shared and legacy mobile entities to replay tables", () => {
    expect(outboxReplayTableForEntity("nodes")).toBe("nodes");
    expect(outboxReplayTableForEntity("noteBlock")).toBe("notes");
    expect(outboxReplayTableForEntity("mediaAsset")).toBe("media_assets");
    expect(outboxReplayTableForEntity("notes")).toBe("notes");
    expect(outboxReplayTableForEntity("media_assets")).toBe("media_assets");
    expect(() => outboxReplayTableForEntity("unknown")).toThrow(
      "Unsupported outbox entity",
    );
  });

  it("builds insert, update, and delete plans with idempotent table targets", () => {
    expect(
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "insert",
        payload: { id: "node-1", title: "Pin" },
        version: 1,
      }),
    ).toMatchObject({
      action: "insert",
      entityId: "node-1",
      table: "nodes",
      payload: { id: "node-1", title: "Pin" },
    });

    expect(
      buildOutboxReplayPlan({
        entity: "noteBlock",
        entityId: "note-1",
        operation: "update",
        payload: { id: "note-1", text: "Updated" },
        version: 1,
      }),
    ).toMatchObject({
      action: "update",
      entityId: "note-1",
      table: "notes",
    });

    expect(
      buildOutboxReplayPlan({
        entity: "mediaAsset",
        entityId: "media-1",
        operation: "delete",
        payload: { id: "media-1" },
        version: 1,
      }),
    ).toMatchObject({
      action: "delete",
      entityId: "media-1",
      table: "media_assets",
      payload: { id: "media-1" },
    });
  });

  it("builds media upload plans and marks unsupported upload entities", () => {
    expect(
      buildOutboxReplayPlan({
        entity: "mediaAsset",
        entityId: "media-1",
        operation: "upload",
        payload: {
          id: "media-1",
          localPath: "file:///local/photo.jpg",
          storagePath: "owner/walkthroughs/wt/media/media-1.jpg",
        },
        version: 1,
      }),
    ).toMatchObject({
      action: "upload",
      entity: "mediaAsset",
      unsupportedReason: undefined,
    });

    expect(
      buildOutboxReplayPlan({
        entity: "audioRecording",
        entityId: "audio-1",
        operation: "upload",
        payload: {
          id: "audio-1",
          localPath: "file:///local/audio.m4a",
          storagePath: "owner/walkthroughs/wt/audio/audio-1.m4a",
        },
        version: 1,
      }),
    ).toMatchObject({
      action: "upload",
      entity: "audioRecording",
      unsupportedReason:
        "Upload outbox replay is only implemented for mediaAsset payloads on mobile.",
    });
  });

  it("rejects malformed payloads and mismatched queued entity ids", () => {
    expect(() =>
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "insert",
        payload: { title: "Missing id" },
        version: 1,
      }),
    ).toThrow("insert outbox payload must be an object with a string id");

    expect(() =>
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "insert",
        payload: { id: "other-node" },
        version: 1,
      }),
    ).toThrow("does not match queued entity_id");
  });
});
