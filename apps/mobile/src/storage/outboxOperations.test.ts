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

  it("builds a walkthrough rename plan scoped to the walkthrough itself", () => {
    expect(
      buildOutboxReplayPlan({
        entity: "walkthrough",
        entityId: "wt-1",
        operation: "update",
        payload: { id: "wt-1", name: "Collier lobby", base_name: "Site", base_updated_at: "2026-11-15T00:00:00.000Z" },
        version: 1,
      }),
    ).toMatchObject({
      action: "update",
      table: "walkthroughs",
      identity: { walkthroughId: "wt-1", baseUpdatedAt: "2026-11-15T00:00:00.000Z" },
      patch: { name: "Collier lobby" },
      baseName: "Site",
    });
    for (const name of ["", "  padded  ", "x".repeat(201), "tab\there", 7]) {
      expect(() =>
        buildOutboxReplayPlan({
          entity: "walkthrough",
          entityId: "wt-1",
          operation: "update",
          payload: { id: "wt-1", name, base_name: "Site", base_updated_at: null },
          version: 1,
        }),
      ).toThrow();
    }
  });

  it("builds insert, update, and delete plans with idempotent table targets", () => {
    expect(
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "insert",
        payload: {
          id: "node-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          floor_id: "floor-1",
          client_id: "node-1",
          title: "Pin",
          page_index: 0,
          x_pct: 0.5,
          y_pct: 0.25,
        },
        version: 1,
      }),
    ).toMatchObject({
      action: "insert",
      entityId: "node-1",
      table: "nodes",
      payload: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        floor_id: "floor-1",
        client_id: "node-1",
        title: "Pin",
        page_index: 0,
        x_pct: 0.5,
        y_pct: 0.25,
      },
    });

    expect(
      buildOutboxReplayPlan({
        entity: "noteBlock",
        entityId: "note-1",
        operation: "update",
        payload: {
          id: "note-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          base_updated_at: "2026-07-14T10:00:00.000Z",
          text: "Updated",
          input_kind: "typed",
        },
        version: 1,
      }),
    ).toMatchObject({
      action: "update",
      entityId: "note-1",
      table: "notes",
      identity: {
        walkthroughId: "wt-1",
        baseUpdatedAt: "2026-07-14T10:00:00.000Z",
      },
      patch: { text: "Updated", input_kind: "typed" },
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

  it("strips server-owned fields from node inserts and note updates", () => {
    const insert = buildOutboxReplayPlan({
      entity: "nodes",
      entityId: "node-1",
      operation: "insert",
      payload: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        floor_id: "floor-1",
        node_type_id: "forged-cross-scope-type",
        client_id: "node-1",
        title: "Pin",
        page_index: 0,
        x_pct: 0.5,
        y_pct: 0.25,
        created_at: "forged",
        updated_at: "forged",
        deleted_at: "forged",
        organization_id: "forged",
      },
      version: 1,
    });
    expect(insert).toMatchObject({
      action: "insert",
      payload: {
        id: "node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        floor_id: "floor-1",
        client_id: "node-1",
        title: "Pin",
        page_index: 0,
        x_pct: 0.5,
        y_pct: 0.25,
      },
    });
    expect((insert as { payload: Record<string, unknown> }).payload).not.toHaveProperty(
      "updated_at",
    );
    // The Category travels with the node; replay checks it is in scope
    // before the row is written (syncQueue assertNodeTypeAvailable).
    expect((insert as { payload: Record<string, unknown> }).payload).toHaveProperty(
      "node_type_id",
      "forged-cross-scope-type",
    );

    const update = buildOutboxReplayPlan({
      entity: "noteBlock",
      entityId: "note-1",
      operation: "update",
      payload: {
        id: "note-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        base_updated_at: "2026-07-14T10:00:00.000Z",
        text: "Updated",
        input_kind: "typed",
        floor_id: "forged-cross-scope-floor",
        node_id: "forged-cross-scope-node",
        updated_at: "forged",
        version: 999,
        deleted_at: "forged",
      },
      version: 1,
    });
    expect(update).toMatchObject({
      action: "update",
      patch: { text: "Updated", input_kind: "typed" },
    });
    expect((update as { patch: Record<string, unknown> }).patch).not.toHaveProperty(
      "version",
    );
    expect((update as { patch: Record<string, unknown> }).patch).not.toHaveProperty(
      "floor_id",
    );
    expect((update as { patch: Record<string, unknown> }).patch).not.toHaveProperty(
      "node_id",
    );
  });

  it("carries a node's Category on inserts and edits, and rejects a malformed one", () => {
    const base = {
      id: "node-1",
      owner_id: "owner-1",
      walkthrough_id: "wt-1",
      floor_id: "floor-1",
      client_id: "node-1",
      title: "Node 1",
      page_index: 0,
      x_pct: 0.5,
      y_pct: 0.5,
    };
    expect(
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "insert",
        payload: { ...base, node_type_id: null },
        version: 1,
      }),
    ).toMatchObject({ action: "insert", payload: { node_type_id: null } });
    expect(() =>
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "insert",
        payload: { ...base, node_type_id: 7 },
        version: 1,
      }),
    ).toThrow("invalid canonical node insert");

    const update = buildOutboxReplayPlan({
      entity: "nodes",
      entityId: "node-1",
      operation: "update",
      payload: {
        id: "node-1",
        walkthrough_id: "wt-1",
        base_updated_at: "2026-11-15T10:00:00.000Z",
        node_type_id: "type-2",
      },
      version: 1,
    });
    expect(update).toMatchObject({ action: "update", patch: { node_type_id: "type-2" } });
    expect(() =>
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "update",
        payload: {
          id: "node-1",
          walkthrough_id: "wt-1",
          base_updated_at: "2026-11-15T10:00:00.000Z",
          node_type_id: { forged: true },
        },
        version: 1,
      }),
    ).toThrow();
  });

  it("requires scoped CAS identity for node and note mutations", () => {
    expect(() =>
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "update",
        payload: {
          id: "node-1",
          walkthrough_id: "wt-1",
          title: "Updated",
        },
        version: 1,
      }),
    ).toThrow("base_updated_at");

    expect(
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "delete",
        payload: {
          id: "node-1",
          walkthrough_id: "wt-1",
          base_updated_at: null,
          deleted_at: "2026-07-14T11:00:00.000Z",
        },
        version: 1,
      }),
    ).toMatchObject({
      identity: {
        walkthroughId: "wt-1",
        baseUpdatedAt: null,
      },
      deletedAt: "2026-07-14T11:00:00.000Z",
    });
  });

  it("keeps legitimate v1 node inserts with x/y coordinates replayable", () => {
    expect(
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "legacy-node-1",
        operation: "insert",
        payload: {
          id: "legacy-node-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          title: "Legacy pin",
          x: 320,
          y: 180,
        },
        version: 1,
      }),
    ).toMatchObject({
      action: "insert",
      entity: "nodes",
      payload: {
        id: "legacy-node-1",
        owner_id: "owner-1",
        walkthrough_id: "wt-1",
        title: "Legacy pin",
        x: 320,
        y: 180,
      },
    });
  });

  it("does not treat immutable row attribution as mutation authorization", () => {
    const plan = buildOutboxReplayPlan({
      entity: "nodes",
      entityId: "node-1",
      operation: "update",
      payload: {
        id: "node-1",
        owner_id: "creator-owner",
        walkthrough_id: "wt-1",
        base_updated_at: "2026-07-14T10:00:00.000Z",
        title: "Collaborator edit",
      },
      version: 1,
    });

    expect(plan).toMatchObject({
      identity: {
        walkthroughId: "wt-1",
        baseUpdatedAt: "2026-07-14T10:00:00.000Z",
      },
      patch: { title: "Collaborator edit" },
    });
    expect((plan as { identity: Record<string, unknown> }).identity).not.toHaveProperty(
      "ownerId",
    );
  });

  it("builds replayable media and audio upload plans", () => {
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
      unsupportedReason: undefined,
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

    expect(() =>
      buildOutboxReplayPlan({
        entity: "nodes",
        entityId: "node-1",
        operation: "insert",
        payload: {
          id: "node-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          floor_id: "floor-1",
          client_id: "node-1",
          title: "Pin",
          page_index: -1,
          x_pct: 2,
          y_pct: 0.5,
        },
        version: 1,
      }),
    ).toThrow("canonical node insert");

    expect(() =>
      buildOutboxReplayPlan({
        entity: "noteBlock",
        entityId: "note-1",
        operation: "insert",
        payload: {
          id: "note-1",
          owner_id: "owner-1",
          walkthrough_id: "wt-1",
          client_id: "note-1",
          input_kind: "voice",
          text: "Note",
        },
        version: 1,
      }),
    ).toThrow("canonical note insert");
  });
});
