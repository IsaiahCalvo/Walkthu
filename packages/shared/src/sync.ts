import type { EntityId, IsoTimestamp, SyncConflict } from "./types";

export type EntitySnapshot = {
  version: number;
  deletedAt: IsoTimestamp | null;
  data: Record<string, unknown>;
};

type ResolveIncomingEntityInput = {
  entity: string;
  entityId: EntityId;
  walkthroughId?: EntityId | null;
  baseVersion: number;
  local: EntitySnapshot;
  remote: EntitySnapshot;
  now?: IsoTimestamp;
};

export type SyncResolution =
  | {
      kind: "apply-remote";
      entity: string;
      entityId: EntityId;
      nextVersion: number;
      snapshot: EntitySnapshot;
    }
  | {
      kind: "keep-local";
      entity: string;
      entityId: EntityId;
      nextVersion: number;
      snapshot: EntitySnapshot;
    }
  | {
      kind: "conflict";
      conflict: SyncConflict;
    };

export function resolveIncomingEntity(
  input: ResolveIncomingEntityInput,
): SyncResolution {
  const localChanged = input.local.version > input.baseVersion;
  const remoteChanged = input.remote.version > input.baseVersion;

  if (!localChanged && remoteChanged) {
    return {
      kind: "apply-remote",
      entity: input.entity,
      entityId: input.entityId,
      nextVersion: input.remote.version,
      snapshot: input.remote,
    };
  }

  if (localChanged && !remoteChanged) {
    return {
      kind: "keep-local",
      entity: input.entity,
      entityId: input.entityId,
      nextVersion: input.local.version,
      snapshot: input.local,
    };
  }

  if (JSON.stringify(input.local) === JSON.stringify(input.remote)) {
    return {
      kind: "apply-remote",
      entity: input.entity,
      entityId: input.entityId,
      nextVersion: input.remote.version,
      snapshot: input.remote,
    };
  }

  return {
    kind: "conflict",
    conflict: {
      id: `${input.entity}:${input.entityId}:${input.local.version}:${input.remote.version}`,
      entity: input.entity,
      entityId: input.entityId,
      walkthroughId: input.walkthroughId ?? null,
      localVersion: input.local.version,
      remoteVersion: input.remote.version,
      localSnapshot: input.local,
      remoteSnapshot: input.remote,
      status: "unresolved",
      createdAt: input.now ?? new Date().toISOString(),
      resolvedAt: null,
    },
  };
}
