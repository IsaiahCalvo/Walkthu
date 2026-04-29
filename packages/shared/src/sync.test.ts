import { describe, expect, it } from "vitest";
import { resolveIncomingEntity } from "./sync";

describe("sync conflict handling", () => {
  it("preserves both local and remote versions when both changed offline", () => {
    const result = resolveIncomingEntity({
      entity: "nodes",
      entityId: "node-1",
      baseVersion: 2,
      local: { version: 3, deletedAt: null, data: { title: "Local title" } },
      remote: { version: 4, deletedAt: null, data: { title: "Remote title" } },
    });

    expect(result.kind).toBe("conflict");
    expect(result.conflict).toMatchObject({
      entity: "nodes",
      entityId: "node-1",
      localVersion: 3,
      remoteVersion: 4,
      status: "unresolved",
    });
  });

  it("accepts the remote version when the local copy did not change", () => {
    expect(
      resolveIncomingEntity({
        entity: "media_assets",
        entityId: "media-1",
        baseVersion: 5,
        local: { version: 5, deletedAt: null, data: { nodeId: null } },
        remote: { version: 6, deletedAt: null, data: { nodeId: "node-1" } },
      }),
    ).toMatchObject({
      kind: "apply-remote",
      entityId: "media-1",
      nextVersion: 6,
    });
  });
});
