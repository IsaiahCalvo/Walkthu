import NetInfo from "@react-native-community/netinfo";
import {
  createOutboxReplayError,
  planOutboxFailure,
} from "@walkthrough/shared";
import { supabase } from "@/lib/supabase";
import {
  listOutboxOperations,
  markOutboxFailed,
  markOutboxSynced,
  updateOutboxPayload,
  upsertCachedWalkthroughs,
} from "@/storage/localDatabase";
import {
  buildOutboxReplayPlan,
  type OutboxReplayPlan,
} from "@/storage/outboxOperations";

const REMOTE_WALKTHROUGH_PAGE_SIZE = 100;

export async function cacheRemoteWalkthroughs(
  options: { pageSize?: number } = {},
) {
  const pageSize = Math.max(1, options.pageSize ?? REMOTE_WALKTHROUGH_PAGE_SIZE);
  let start = 0;
  let cached = 0;

  for (;;) {
    const end = start + pageSize - 1;
    const { data, error } = await supabase
      .from("walkthroughs")
      .select("id,name,address,status,owner_id,updated_at")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, end);

    if (error) {
      throw error;
    }

    const rows = data ?? [];
    if (rows.length === 0) break;

    await upsertCachedWalkthroughs(rows);
    cached += rows.length;

    if (rows.length < pageSize) break;
    start += pageSize;
  }

  return { cached };
}

export async function syncOutbox() {
  const state = await NetInfo.fetch();
  if (!state.isConnected) {
    return { synced: 0, failed: 0, skipped: true, delayed: 0, deadLettered: 0 };
  }

  const operations = await listOutboxOperations();
  const now = new Date();
  let synced = 0;
  let failed = 0;
  let delayed = 0;
  let deadLettered = 0;

  for (const operation of operations) {
    if (!isOutboxOperationDue(operation.next_attempt_at, now)) {
      delayed += 1;
      break;
    }

    try {
      const payload = parseQueuedPayload(operation.payload);
      const plan = buildOutboxReplayPlan({
        entity: operation.entity,
        entityId: operation.entity_id,
        operation: operation.operation,
        payload,
        version: operation.version,
      });
      const { error } = await replayOutboxPlan(plan, operation.id);

      if (error) {
        throw error;
      }

      await markOutboxSynced(operation.id);
      synced += 1;
    } catch (error) {
      const failure = planOutboxFailure({
        error,
        previousAttempts: operation.attempts,
        now,
      });
      await markOutboxFailed(operation.id, failure);
      failed += 1;
      if (failure.state === "dead_letter") {
        deadLettered += 1;
      }
    }
  }

  return { synced, failed, skipped: false, delayed, deadLettered };
}

async function replayOutboxPlan(plan: OutboxReplayPlan, outboxId: string) {
  switch (plan.action) {
    case "insert":
      return supabase.from(plan.table).upsert(plan.payload, { onConflict: "id" });
    case "update":
      return supabase.from(plan.table).upsert(plan.payload, { onConflict: "id" });
    case "delete":
      return supabase
        .from(plan.table)
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", plan.entityId);
    case "upload":
      if (plan.unsupportedReason) {
        throw createOutboxReplayError("unsupported_upload", plan.unsupportedReason);
      }
      return replayMediaAssetUpload(plan, outboxId);
  }
}

async function replayMediaAssetUpload(
  plan: Extract<OutboxReplayPlan, { action: "upload" }>,
  outboxId: string,
) {
  const payload = normalizeMediaAssetUploadPayload(plan.payload);

  if (!payload.uploadCompletedAt) {
    const file = await blobFromLocalUri(payload.localPath);
    const { error: uploadError } = await supabase.storage
      .from(payload.bucketName)
      .upload(payload.storagePath, file, {
        contentType: payload.contentType,
        upsert: true,
    });
    if (uploadError) return { error: uploadError };

    payload.uploadCompletedAt = new Date().toISOString();
    await updateOutboxPayload(outboxId, payload);
  }

  return supabase.from("media_assets").upsert(mediaAssetRowFromUpload(payload), {
    onConflict: "id",
  });
}

async function blobFromLocalUri(localPath: string): Promise<Blob> {
  const response = await fetch(localPath);
  if (!response.ok) {
    throw createOutboxReplayError(
      "local_file_unavailable",
      `Could not read local media file: ${response.status}`,
    );
  }
  return response.blob();
}

function normalizeMediaAssetUploadPayload(
  payload: Record<string, unknown>,
): MediaAssetUploadPayload {
  const storagePath = stringField(payload, "storagePath") ?? stringField(payload, "storage_path");
  const localPath = stringField(payload, "localPath") ?? stringField(payload, "local_path");
  const bucketName = stringField(payload, "bucketName") ?? "walkthrough-assets";
  const contentType = stringField(payload, "contentType") ?? defaultContentType(payload.kind);
  const kind = payload.kind === "video" ? "video" : "photo";
  const capturedAtMs =
    typeof payload.captured_at_ms === "number" ? payload.captured_at_ms : 0;

  if (!storagePath) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Media upload payload is missing storagePath.",
    );
  }
  if (!localPath) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Media upload payload is missing localPath.",
    );
  }

  return {
    id: requiredString(payload, "id"),
    owner_id: requiredString(payload, "owner_id"),
    walkthrough_id: requiredString(payload, "walkthrough_id"),
    node_id: stringField(payload, "node_id"),
    client_id: stringField(payload, "client_id") ?? requiredString(payload, "id"),
    kind,
    localPath,
    local_path: localPath,
    storagePath,
    storage_path: storagePath,
    bucketName,
    contentType,
    captured_at_ms: capturedAtMs,
    uploadCompletedAt: stringField(payload, "uploadCompletedAt"),
  };
}

function mediaAssetRowFromUpload(payload: MediaAssetUploadPayload) {
  return {
    id: payload.id,
    owner_id: payload.owner_id,
    walkthrough_id: payload.walkthrough_id,
    node_id: payload.node_id,
    client_id: payload.client_id,
    kind: payload.kind,
    local_path: payload.local_path,
    storage_path: payload.storage_path,
    captured_at_ms: payload.captured_at_ms,
  };
}

function requiredString(payload: Record<string, unknown>, field: string): string {
  const value = stringField(payload, field);
  if (!value) {
    throw createOutboxReplayError(
      "malformed_payload",
      `Media upload payload is missing ${field}.`,
    );
  }
  return value;
}

function stringField(payload: Record<string, unknown>, field: string): string | null {
  const value = payload[field];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function defaultContentType(kind: unknown): string {
  return kind === "video" ? "video/mp4" : "image/jpeg";
}

function isOutboxOperationDue(
  nextAttemptAt: string | null,
  now: Date,
): boolean {
  if (!nextAttemptAt) return true;
  const timestamp = Date.parse(nextAttemptAt);
  return Number.isNaN(timestamp) || timestamp <= now.getTime();
}

function parseQueuedPayload(payload: string): Record<string, unknown> {
  try {
    return JSON.parse(payload) as Record<string, unknown>;
  } catch {
    throw createOutboxReplayError(
      "malformed_payload",
      "Outbox payload is not valid JSON.",
    );
  }
}

type MediaAssetUploadPayload = {
  id: string;
  owner_id: string;
  walkthrough_id: string;
  node_id: string | null;
  client_id: string;
  kind: "photo" | "video";
  localPath: string;
  local_path: string;
  storagePath: string;
  storage_path: string;
  bucketName: string;
  contentType: string;
  captured_at_ms: number;
  uploadCompletedAt: string | null;
};
