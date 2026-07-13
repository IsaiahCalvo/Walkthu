import NetInfo from "@react-native-community/netinfo";
import {
  createOutboxReplayError,
  planOutboxFailure,
} from "@walkthrough/shared";
import {
  createMobileSupabaseReplayClient,
  mobileSupabaseUrl,
  supabase,
} from "@/lib/supabase";
import {
  getLocalAudioRecording,
  listOutboxOperations,
  markOutboxFailed,
  markOutboxSynced,
  replaceCachedWalkthroughAccess,
  updateOutboxPayload,
  upsertCachedWalkthroughs,
} from "@/storage/localDatabase";
import {
  buildOutboxReplayPlan,
  type OutboxReplayPlan,
} from "@/storage/outboxOperations";
import {
  uploadToSupabaseStorageResumable,
  type DurableTusUploadSession,
} from "@/sync/resumableUpload";
import { finalizeMobileAudioUpload } from "@/sync/audioFinalization";
import { authorizeMobileAudioUpload } from "@/sync/audioUploadAuthorization";
import { deleteMobileAudioRecording } from "@/sync/audioDeletion";
import { emitMobileAudioSyncFailure } from "@/sync/audioSyncObservability";
import { isMobileAuthenticationRefreshError } from "@/sync/mobileAuthenticationError";

const REMOTE_WALKTHROUGH_PAGE_SIZE = 100;
const MAX_AUDIO_UPLOAD_BYTES = 100 * 1024 * 1024;

type ReplaySupabaseClient = ReturnType<
  typeof createMobileSupabaseReplayClient
>;

type SyncOwnerGuard = {
  assertActive: () => Promise<void>;
  getFreshAccessToken: () => Promise<string>;
  refreshAccessToken: () => Promise<string>;
};

class SyncReplayAbortedError extends Error {
  constructor() {
    super("The signed-in account changed during sync.");
    this.name = "SyncReplayAbortedError";
  }
}

export async function cacheRemoteWalkthroughs(
  options: { userId: string; pageSize?: number },
) {
  const pageSize = Math.max(1, options.pageSize ?? REMOTE_WALKTHROUGH_PAGE_SIZE);
  let start = 0;
  let cached = 0;
  const accessibleWalkthroughIds: string[] = [];
  await assertActiveSessionUser(options.userId);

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
    accessibleWalkthroughIds.push(...rows.map((row) => row.id));
    cached += rows.length;

    if (rows.length < pageSize) break;
    start += pageSize;
  }

  await assertActiveSessionUser(options.userId);
  await replaceCachedWalkthroughAccess(
    options.userId,
    accessibleWalkthroughIds,
  );

  return { cached };
}

async function assertActiveSessionUser(userId: string) {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data.session?.user.id !== userId) {
    throw new Error("Session changed during walkthrough refresh.");
  }
}

const activeSyncRuns = new Map<string, Promise<SyncOutboxResult>>();

export function syncOutbox(ownerId: string) {
  const activeSyncRun = activeSyncRuns.get(ownerId);
  if (activeSyncRun) return activeSyncRun;

  const run = syncOutboxOnce(ownerId).finally(() => {
    if (activeSyncRuns.get(ownerId) === run) {
      activeSyncRuns.delete(ownerId);
    }
  });
  activeSyncRuns.set(ownerId, run);
  return run;
}

async function syncOutboxOnce(ownerId: string): Promise<SyncOutboxResult> {
  const state = await NetInfo.fetch();
  if (!state.isConnected) {
    return { synced: 0, failed: 0, skipped: true, delayed: 0, deadLettered: 0 };
  }

  const ownerGuard = createSyncOwnerGuard(ownerId);
  let accessToken: string;
  try {
    accessToken = await ownerGuard.getFreshAccessToken();
  } catch (error) {
    if (error instanceof SyncReplayAbortedError) {
      return {
        synced: 0,
        failed: 0,
        skipped: true,
        delayed: 0,
        deadLettered: 0,
      };
    }
    throw error;
  }
  const replayClient = createMobileSupabaseReplayClient(accessToken);
  const operations = await listOutboxOperations({ ownerId });
  const now = new Date();
  let synced = 0;
  let failed = 0;
  let delayed = 0;
  let deadLettered = 0;
  let aborted = false;

  for (const operation of operations) {
    if (!isOutboxOperationDue(operation.next_attempt_at, now)) {
      delayed += 1;
      break;
    }

    try {
      await ownerGuard.assertActive();
      const payload = parseQueuedPayload(operation.payload);
      const plan = buildOutboxReplayPlan({
        entity: operation.entity,
        entityId: operation.entity_id,
        operation: operation.operation,
        payload,
        version: operation.version,
      });
      const { error } = await replayOutboxPlan(
        plan,
        operation.id,
        replayClient,
        ownerGuard,
        accessToken,
        ownerId,
      );

      await ownerGuard.assertActive();
      if (error) {
        throw error;
      }

      if (
        operation.entity === "audioRecording" &&
        operation.operation === "upload"
      ) {
        await markOutboxSynced(operation.id, {
          entity: operation.entity,
          entityId: operation.entity_id,
          attachedAt: new Date().toISOString(),
        });
      } else {
        await markOutboxSynced(operation.id);
      }
      synced += 1;
    } catch (error) {
      if (error instanceof SyncReplayAbortedError) {
        aborted = true;
        break;
      }
      try {
        await ownerGuard.assertActive();
      } catch (guardError) {
        if (guardError instanceof SyncReplayAbortedError) {
          aborted = true;
          break;
        }
        throw guardError;
      }
      const failure =
        operation.entity === "audioRecording" && operation.operation === "upload"
        ? planOutboxFailure({
            error,
            previousAttempts: operation.attempts,
            now,
            // A captured local master is irreplaceable. Transient upload and
            // finalization failures keep retrying with capped backoff until
            // success or a terminal local-file/identity failure is observed.
            maxAttempts: Number.POSITIVE_INFINITY,
          })
        : planOutboxFailure({
            error,
            previousAttempts: operation.attempts,
            now,
          });
      if (
        operation.entity === "audioRecording" &&
        operation.operation === "upload"
      ) {
        await markOutboxFailed(operation.id, failure, {
          entity: operation.entity,
          entityId: operation.entity_id,
        });
      } else {
        await markOutboxFailed(operation.id, failure);
      }
      failed += 1;
      if (failure.state === "dead_letter") {
        deadLettered += 1;
      }
    }
  }

  return { synced, failed, skipped: aborted, delayed, deadLettered };
}

function createSyncOwnerGuard(ownerId: string): SyncOwnerGuard {
  const activeSession = async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error || data.session?.user.id !== ownerId) {
      throw new SyncReplayAbortedError();
    }
    return data.session;
  };
  const refreshAccessToken = async () => {
    const { data, error } = await supabase.auth.refreshSession();
    if (data.session && data.session.user.id !== ownerId) {
      throw new SyncReplayAbortedError();
    }
    if (!data.session && !error) {
      throw new SyncReplayAbortedError();
    }
    if (error || !data.session?.access_token) {
      throw createOutboxReplayError(
        "transient_error",
        "Authentication is temporarily unavailable.",
        false,
      );
    }
    return data.session.access_token;
  };

  return {
    async assertActive() {
      await activeSession();
    },
    async getFreshAccessToken() {
      const session = await activeSession();
      if (accessTokenExpiresSoon(session.expires_at)) {
        return refreshAccessToken();
      }
      return session.access_token;
    },
    refreshAccessToken,
  };
}

function accessTokenExpiresSoon(expiresAt: number | null | undefined) {
  return (
    typeof expiresAt === "number" &&
    Number.isFinite(expiresAt) &&
    expiresAt <= Math.floor(Date.now() / 1000) + 60
  );
}

async function replayWithOneAuthenticationRefresh<T>(
  ownerGuard: SyncOwnerGuard,
  replay: (accessToken: string) => Promise<T>,
) {
  const accessToken = await ownerGuard.getFreshAccessToken();
  try {
    return await replay(accessToken);
  } catch (error) {
    if (!isMobileAuthenticationRefreshError(error)) {
      throw error;
    }
  }

  // Client helpers tag only explicit server 401s. Authorization authenticates
  // before reservation; bound the retry, while finalization stays idempotent.
  await ownerGuard.assertActive();
  const refreshedAccessToken = await ownerGuard.refreshAccessToken();
  await ownerGuard.assertActive();
  return replay(refreshedAccessToken);
}

async function replayOutboxPlan(
  plan: OutboxReplayPlan,
  outboxId: string,
  replayClient: ReplaySupabaseClient,
  ownerGuard: SyncOwnerGuard,
  accessToken: string,
  ownerId: string,
) {
  switch (plan.action) {
    case "insert":
    case "update":
      await ownerGuard.assertActive();
      return replayClient
        .from(plan.table)
        .upsert(plan.payload, { onConflict: "id" });
    case "delete":
      await ownerGuard.assertActive();
      if (plan.entity === "audioRecording") {
        const payloadWalkthroughId = (plan.payload as Record<string, unknown>)[
          "walkthrough_id"
        ];
        let walkthroughId =
          typeof payloadWalkthroughId === "string" &&
          payloadWalkthroughId.trim().length > 0
            ? payloadWalkthroughId
            : null;
        if (!walkthroughId) {
          const localRecording = await getLocalAudioRecording(plan.entityId);
          await ownerGuard.assertActive();
          if (
            localRecording?.owner_id === ownerId &&
            localRecording.walkthrough_id.trim().length > 0
          ) {
            walkthroughId = localRecording.walkthrough_id;
            await updateOutboxPayload(outboxId, {
              ...plan.payload,
              walkthrough_id: walkthroughId,
            });
            await ownerGuard.assertActive();
          }
        }
        if (!walkthroughId) {
          throw createOutboxReplayError(
            "payload_mismatch",
            "Audio recording deletion is missing its walkthrough identity.",
          );
        }
        await deleteMobileAudioRecording({
          accessToken,
          walkthroughId,
          recordingId: plan.entityId,
        });
        return { error: null };
      }
      return replayClient
        .from(plan.table)
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", plan.entityId);
    case "upload":
      if (plan.unsupportedReason) {
        throw createOutboxReplayError("unsupported_upload", plan.unsupportedReason);
      }
      if (plan.entity === "audioRecording") {
        return replayAudioRecordingUpload(plan, outboxId, ownerGuard);
      }
      return replayMediaAssetUpload(
        plan,
        outboxId,
        replayClient,
        ownerGuard,
      );
  }
}

async function replayAudioRecordingUpload(
  plan: Extract<OutboxReplayPlan, { action: "upload" }>,
  outboxId: string,
  ownerGuard: SyncOwnerGuard,
) {
  const payload = normalizeAudioRecordingUploadPayload(plan.payload);
  const request = {
    walkthroughId: payload.walkthrough_id,
    recordingId: payload.id,
    clientId: payload.client_id,
    version: payload.version,
    storagePath: payload.storagePath,
    contentType: payload.contentType,
    fileSizeBytes: payload.fileSizeBytes,
    durationMs: payload.duration_ms,
    startedAt: payload.started_at,
    endedAt: payload.ended_at,
  };

  await ownerGuard.assertActive();
  const authorization = await replayWithOneAuthenticationRefresh(
    ownerGuard,
    (accessToken) =>
      authorizeMobileAudioUpload({
        ...request,
        accessToken,
      }),
  );
  await ownerGuard.assertActive();
  if (authorization.storagePath !== payload.storagePath) {
    throw createOutboxReplayError(
      "payload_mismatch",
      "Audio upload authorization returned an unexpected storage path.",
    );
  }

  if (authorization.uploadRequired) {
    if (!authorization.uploadToken) {
      throw createOutboxReplayError(
        "transient_error",
        "Audio upload authorization is temporarily unavailable.",
        false,
      );
    }
    if (payload.uploadCompletedAt) {
      payload.uploadCompletedAt = null;
      payload.uploadSession = null;
      await updateOutboxPayload(outboxId, { ...payload });
    }
    try {
      await ownerGuard.assertActive();
      await uploadToSupabaseStorageResumable({
        supabaseUrl: mobileSupabaseUrl,
        uploadToken: authorization.uploadToken,
        bucketName: payload.bucketName,
        objectPath: payload.storagePath,
        localFileUri: payload.localPath,
        uploadSize: payload.fileSizeBytes,
        contentType: payload.contentType,
        previousSession: payload.uploadSession,
        onUploadSession: async (session) => {
          await ownerGuard.assertActive();
          payload.uploadSession = session;
          await updateOutboxPayload(outboxId, { ...payload });
        },
      });
      await ownerGuard.assertActive();
    } catch (error) {
      emitMobileAudioSyncFailure({ stage: "upload", cause: "network" });
      if (
        error instanceof SyncReplayAbortedError ||
        (error instanceof Error &&
          "outboxFailureCode" in error &&
          typeof error.outboxFailureCode === "string" &&
          "terminalOutboxFailure" in error &&
          error.terminalOutboxFailure === true)
      ) {
        throw error;
      }
      throw createOutboxReplayError(
        "transient_error",
        "Audio upload is temporarily unavailable.",
        false,
      );
    }

    payload.uploadCompletedAt = new Date().toISOString();
    await updateOutboxPayload(outboxId, { ...payload });
  } else if (!payload.uploadCompletedAt || payload.uploadSession) {
    payload.uploadCompletedAt = new Date().toISOString();
    payload.uploadSession = null;
    await updateOutboxPayload(outboxId, { ...payload });
  }

  await ownerGuard.assertActive();
  await replayWithOneAuthenticationRefresh(ownerGuard, (accessToken) =>
    finalizeMobileAudioUpload({
      ...request,
      accessToken,
    }),
  );
  await ownerGuard.assertActive();
  return { error: null };
}

async function replayMediaAssetUpload(
  plan: Extract<OutboxReplayPlan, { action: "upload" }>,
  outboxId: string,
  replayClient: ReplaySupabaseClient,
  ownerGuard: SyncOwnerGuard,
) {
  const payload = normalizeMediaAssetUploadPayload(plan.payload);

  if (!payload.uploadCompletedAt) {
    const file = await blobFromLocalUri(payload.localPath, "media");
    await ownerGuard.assertActive();
    const { error: uploadError } = await replayClient.storage
      .from(payload.bucketName)
      .upload(payload.storagePath, file, {
        contentType: payload.contentType,
        upsert: true,
      });
    await ownerGuard.assertActive();
    if (uploadError) return { error: uploadError };

    payload.uploadCompletedAt = new Date().toISOString();
    await updateOutboxPayload(outboxId, payload);
  }

  await ownerGuard.assertActive();
  return replayClient
    .from("media_assets")
    .upsert(mediaAssetRowFromUpload(payload), {
      onConflict: "id",
    });
}

async function blobFromLocalUri(
  localPath: string,
  kind: "audio" | "media",
): Promise<Blob> {
  const response = await fetch(localPath);
  if (!response.ok) {
    throw createOutboxReplayError(
      "local_file_unavailable",
      `Could not read local ${kind} file: ${response.status}`,
    );
  }
  return response.blob();
}

function normalizeAudioRecordingUploadPayload(
  payload: Record<string, unknown>,
): AudioRecordingUploadPayload {
  const id = requiredString(payload, "id", "Audio");
  const ownerId = requiredString(payload, "owner_id", "Audio");
  const walkthroughId = requiredString(payload, "walkthrough_id", "Audio");
  const localPath = requiredString(payload, "localPath", "Audio");
  const storagePath = requiredString(payload, "storagePath", "Audio");
  const bucketName = stringField(payload, "bucketName") ?? "walkthrough-assets";
  const contentType = stringField(payload, "contentType") ?? "audio/mp4";
  const clientId = stringField(payload, "client_id") ?? id;
  const durationMs = nonNegativeNumber(payload, "duration_ms", "Audio");
  const fileSizeBytes = positiveInteger(
    payload.fileSizeBytes ?? payload.file_size_bytes,
    "Audio upload payload is missing fileSizeBytes.",
  );
  const startedAt = requiredIsoTimestamp(payload, "started_at");
  const endedAt = requiredIsoTimestamp(payload, "ended_at");
  const version = positiveInteger(payload.version ?? 1, "Audio version must be positive.");

  if (bucketName !== "walkthrough-assets") {
    throw createOutboxReplayError(
      "payload_mismatch",
      "Audio upload payload targets an unsupported bucket.",
    );
  }
  if (fileSizeBytes > MAX_AUDIO_UPLOAD_BYTES) {
    throw createOutboxReplayError(
      "payload_mismatch",
      "Audio upload exceeds the 100 MB storage limit.",
    );
  }
  if (!ALLOWED_AUDIO_CONTENT_TYPES.has(contentType)) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Audio upload payload has an unsupported content type.",
    );
  }
  if (clientId !== id || version !== 1) {
    throw createOutboxReplayError(
      "payload_mismatch",
      "Audio upload payload identity does not match its recording.",
    );
  }
  const expectedPath = `${ownerId}/walkthroughs/${walkthroughId}/recording-uploads/${id}.${audioExtension(contentType)}`;
  if (storagePath !== expectedPath) {
    throw createOutboxReplayError(
      "payload_mismatch",
      "Audio upload payload storage path does not match its recording.",
    );
  }
  if (Date.parse(endedAt) < Date.parse(startedAt)) {
    throw createOutboxReplayError(
      "malformed_payload",
      "Audio upload payload ends before it starts.",
    );
  }

  return {
    id,
    owner_id: ownerId,
    walkthrough_id: walkthroughId,
    client_id: clientId,
    version,
    localPath,
    storagePath,
    bucketName,
    contentType,
    duration_ms: durationMs,
    fileSizeBytes,
    started_at: startedAt,
    ended_at: endedAt,
    uploadCompletedAt: stringField(payload, "uploadCompletedAt"),
    uploadSession: durableUploadSessionField(payload.uploadSession),
  };
}

const ALLOWED_AUDIO_CONTENT_TYPES = new Set([
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/mpeg",
  "audio/wav",
  "audio/webm",
]);

function audioExtension(contentType: string) {
  if (contentType === "audio/aac") return "aac";
  if (contentType === "audio/mpeg") return "mp3";
  if (contentType === "audio/wav") return "wav";
  if (contentType === "audio/webm") return "webm";
  return "m4a";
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

function requiredString(
  payload: Record<string, unknown>,
  field: string,
  context = "Media",
): string {
  const value = stringField(payload, field);
  if (!value) {
    throw createOutboxReplayError(
      "malformed_payload",
      `${context} upload payload is missing ${field}.`,
    );
  }
  return value;
}

function requiredIsoTimestamp(
  payload: Record<string, unknown>,
  field: string,
) {
  const value = requiredString(payload, field, "Audio");
  if (Number.isNaN(Date.parse(value))) {
    throw createOutboxReplayError(
      "malformed_payload",
      `Audio upload payload has an invalid ${field}.`,
    );
  }
  return value;
}

function nonNegativeNumber(
  payload: Record<string, unknown>,
  field: string,
  context: string,
) {
  const value = payload[field];
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw createOutboxReplayError(
      "malformed_payload",
      `${context} upload payload has an invalid ${field}.`,
    );
  }
  return value;
}

function positiveInteger(value: unknown, message: string) {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw createOutboxReplayError("malformed_payload", message);
  }
  return value;
}

function durableUploadSessionField(
  value: unknown,
): DurableTusUploadSession | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const session = value as Partial<DurableTusUploadSession>;
  if (
    typeof session.fingerprint !== "string" ||
    typeof session.size !== "number" ||
    !session.metadata ||
    typeof session.metadata !== "object" ||
    typeof session.creationTime !== "string" ||
    typeof session.urlStorageKey !== "string" ||
    typeof session.uploadUrl !== "string" ||
    session.parallelUploadUrls !== null
  ) {
    return null;
  }
  return session as DurableTusUploadSession;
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

type AudioRecordingUploadPayload = {
  id: string;
  owner_id: string;
  walkthrough_id: string;
  client_id: string;
  version: number;
  localPath: string;
  storagePath: string;
  bucketName: "walkthrough-assets";
  contentType: string;
  duration_ms: number;
  fileSizeBytes: number;
  started_at: string;
  ended_at: string;
  uploadCompletedAt: string | null;
  uploadSession: DurableTusUploadSession | null;
};

type SyncOutboxResult = {
  synced: number;
  failed: number;
  skipped: boolean;
  delayed: number;
  deadLettered: number;
};
