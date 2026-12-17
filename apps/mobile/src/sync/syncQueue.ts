import NetInfo from "@react-native-community/netinfo";
import {
  createOutboxReplayError,
  decideOutboxMutationReplay,
  isRecordingDeletionMode,
  planOutboxFailure,
} from "@walkthrough/shared";
import {
  createMobileSupabaseReplayClient,
  mobileSupabaseUrl,
  supabase,
} from "@/lib/supabase";
import {
  beginWalkthroughRename,
  applyRemoteNodes,
  applyRemoteMedia,
  applyRemoteNotes,
  localMediaIds,
  type RemoteMediaRow,
  type EntityRevisionOutboxTarget,
  getLocalAudioRecording,
  type LocalNodeType,
  listOutboxOperations,
  markOutboxFailed,
  markOutboxSynced,
  replaceCachedNodeTypes,
  replaceCachedWalkthroughAccess,
  type RemoteNodeRow,
  type RemoteNoteRow,
  updateOutboxPayload,
  upsertCachedWalkthroughs,
} from "@/storage/localDatabase";
import {
  buildOutboxReplayPlan,
  mobileRevisionEntityFor,
  type OutboxDeleteReplayPlan,
  type OutboxInsertReplayPlan,
  type OutboxMutationIdentity,
  type OutboxReplayPlan,
  type OutboxUpdateReplayPlan,
} from "@/storage/outboxOperations";
import {
  uploadToSupabaseStorageResumable,
  type DurableTusUploadSession,
} from "@/sync/resumableUpload";
import { saveWebPhotos } from "@/lib/webPhotos";
import { finalizeMobileAudioUpload } from "@/sync/audioFinalization";
import { authorizeMobileAudioUpload } from "@/sync/audioUploadAuthorization";
import { deleteMobileAudioRecording } from "@/sync/audioDeletion";
import { emitMobileAudioSyncFailure } from "@/sync/audioSyncObservability";
import { isMobileAuthenticationRefreshError } from "@/sync/mobileAuthenticationError";
import { flushRecordingTraces } from "@/sync/recordingTraces";
import { isMobileFeatureOn } from "@/lib/releaseChannel";
import { runOutboxReplay } from "@/sync/outboxReplayLock";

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

type CacheOptions = { userId: string; pageSize?: number };
const cacheRuns = new Map<string, Promise<{ cached: number }>>();

// An older list can otherwise arrive after a second save and replace the
// newer title and access map. Always fetch again after the preceding pass.
export function cacheRemoteWalkthroughs(options: CacheOptions) {
  const prior = cacheRuns.get(options.userId);
  const run = (prior ? prior.catch(() => undefined) : Promise.resolve())
    .then(() => cacheRemoteWalkthroughsOnce(options))
    .finally(() => {
      if (cacheRuns.get(options.userId) === run) cacheRuns.delete(options.userId);
    });
  cacheRuns.set(options.userId, run);
  return run;
}

async function cacheRemoteWalkthroughsOnce(options: CacheOptions) {
  const pageSize = Math.max(1, options.pageSize ?? REMOTE_WALKTHROUGH_PAGE_SIZE);
  let start = 0;
  let cached = 0;
  const accessibleWalkthroughIds: string[] = [];
  await assertActiveSessionUser(options.userId);

  for (;;) {
    const end = start + pageSize - 1;
    const { data, error } = await supabase
      .from("walkthroughs")
      // Archive is a list filter, not loss of access. Retain the ID so pending
      // offline edits are not mistaken for edits to a revoked walkthrough.
      .select("id,name,address,status,owner_id,updated_at,archived_at")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, end);

    if (error) {
      throw error;
    }

    const rows = data ?? [];
    if (rows.length === 0) break;

    const walkthroughIds = rows.map((row) => row.id);
    const { data: floors, error: floorsError } = await supabase
      .from("floors")
      .select("id,walkthrough_id,level_index")
      .in("walkthrough_id", walkthroughIds)
      .is("deleted_at", null)
      .order("level_index", { ascending: true });
    if (floorsError) {
      throw floorsError;
    }

    const defaultFloorByWalkthrough = new Map<
      string,
      { id: string; levelIndex: number }
    >();
    for (const floor of floors ?? []) {
      const current = defaultFloorByWalkthrough.get(floor.walkthrough_id);
      if (!current || floor.level_index < current.levelIndex) {
        defaultFloorByWalkthrough.set(floor.walkthrough_id, {
          id: floor.id,
          levelIndex: floor.level_index,
        });
      }
    }
    await upsertCachedWalkthroughs(
      rows.map((row) => ({
        ...row,
        default_floor_id: defaultFloorByWalkthrough.get(row.id)?.id ?? null,
      })),
    );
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

// The whole Node look comes down with each Category (KAL-945), so the plan
// and the Category chips draw what the web draws.
const NODE_TYPE_CACHE_SELECT =
  "id,walkthrough_id,template_id,name,color,sort_order,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale";
const REMOTE_NODE_SELECT =
  "id,walkthrough_id,floor_id,title,x_pct,y_pct,page_index,node_type_id,location,building,wing,floor_label,updated_at,deleted_at";
const REMOTE_NODE_PAGE_SIZE = 500;
const REMOTE_NOTE_SELECT = "id,walkthrough_id,node_id,text,updated_at,deleted_at";

/**
 * Brings one walkthrough's Categories and nodes down to the phone, so a
 * Category set on the web shows here. Local edits that haven't synced keep
 * winning until the outbox replays them.
 */
export async function refreshWalkthroughNodes(options: {
  userId: string;
  walkthroughId: string;
}) {
  await assertActiveSessionUser(options.userId);
  const [globalTypes, walkthroughTypes] = await Promise.all([
    supabase
      .from("node_types")
      .select(NODE_TYPE_CACHE_SELECT)
      .is("deleted_at", null)
      .is("walkthrough_id", null)
      .order("sort_order", { ascending: true }),
    supabase
      .from("node_types")
      .select(NODE_TYPE_CACHE_SELECT)
      .is("deleted_at", null)
      .eq("walkthrough_id", options.walkthroughId)
      .order("sort_order", { ascending: true }),
  ]);
  if (globalTypes.error) throw globalTypes.error;
  if (walkthroughTypes.error) throw walkthroughTypes.error;

  const nodes: RemoteNodeRow[] = [];
  for (let start = 0; ; start += REMOTE_NODE_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("nodes")
      .select(REMOTE_NODE_SELECT)
      .eq("walkthrough_id", options.walkthroughId)
      .order("id", { ascending: true })
      .range(start, start + REMOTE_NODE_PAGE_SIZE - 1);
    if (error) throw error;
    const rows = (data ?? []) as RemoteNodeRow[];
    nodes.push(...rows);
    if (rows.length < REMOTE_NODE_PAGE_SIZE) break;
  }

  const notes: RemoteNoteRow[] = [];
  for (let start = 0; ; start += REMOTE_NODE_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("notes")
      .select(REMOTE_NOTE_SELECT)
      .eq("walkthrough_id", options.walkthroughId)
      .order("id", { ascending: true })
      .range(start, start + REMOTE_NODE_PAGE_SIZE - 1);
    if (error) throw error;
    const rows = (data ?? []) as RemoteNoteRow[];
    notes.push(...rows);
    if (rows.length < REMOTE_NODE_PAGE_SIZE) break;
  }

  await assertActiveSessionUser(options.userId);
  const nodeTypes = [
    ...((globalTypes.data ?? []) as LocalNodeType[]),
    ...((walkthroughTypes.data ?? []) as LocalNodeType[]),
  ].map((row) => ({ ...row, sort_order: row.sort_order ?? 0 }));
  await replaceCachedNodeTypes(options.userId, options.walkthroughId, nodeTypes);
  await applyRemoteNodes(options.walkthroughId, nodes);
  await applyRemoteNotes(options.walkthroughId, notes);
  return { nodeTypes: nodeTypes.length, nodes: nodes.length, notes: notes.length };
}

const REMOTE_MEDIA_SELECT = "id,walkthrough_id,node_id,kind,storage_path,captured_at_ms,deleted_at";

/**
 * Brings photos added on the web down to the phone and saves each one, so
 * they show offline later. Returns how many new photos were saved. Photos
 * taken on this phone are not downloaded again.
 */
export async function refreshWalkthroughPhotos(options: {
  userId: string;
  walkthroughId: string;
}) {
  await assertActiveSessionUser(options.userId);
  const rows: RemoteMediaRow[] = [];
  for (let start = 0; ; start += REMOTE_NODE_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("media_assets")
      .select(REMOTE_MEDIA_SELECT)
      .eq("walkthrough_id", options.walkthroughId)
      .eq("kind", "photo")
      .order("id", { ascending: true })
      .range(start, start + REMOTE_NODE_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as RemoteMediaRow[];
    rows.push(...page);
    if (page.length < REMOTE_NODE_PAGE_SIZE) break;
  }
  const onPhone = await localMediaIds(options.walkthroughId);
  const live = rows.filter((row) => row.deleted_at === null);
  const saved = await saveWebPhotos(options.walkthroughId, live, onPhone);
  await assertActiveSessionUser(options.userId);
  await applyRemoteMedia(options.walkthroughId, rows, saved);
  return { saved: live.filter((row) => !onPhone.has(row.id) && saved.has(row.id)).length };
}

async function assertActiveSessionUser(userId: string) {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data.session?.user.id !== userId) {
    throw new Error("Session changed during walkthrough refresh.");
  }
}

const activeSyncRuns = new Map<string, Promise<SyncOutboxResult>>();

export function syncOutbox(ownerId: string, { afterWrite = false } = {}): Promise<SyncOutboxResult> {
  const activeSyncRun = activeSyncRuns.get(ownerId);
  if (activeSyncRun) {
    if (!afterWrite) return activeSyncRun;
    // The active run may already have read its batch. New saves share a
    // follow-up pass, without bypassing backoff or changing accounts.
    return activeSyncRun.then(result =>
      result.outcome === "completed" && !result.failed && !result.delayed
        ? syncOutbox(ownerId) : result);
  }

  // Counted as in flight from here, so the engine plan's Node Undo can't take
  // back a queued delete this run may already be sending.
  const run = runOutboxReplay(ownerId, () => syncOutboxOnce(ownerId)).finally(() => {
    if (activeSyncRuns.get(ownerId) === run) {
      activeSyncRuns.delete(ownerId);
    }
  });
  activeSyncRuns.set(ownerId, run);
  return run;
}

async function syncOutboxOnce(ownerId: string): Promise<SyncOutboxResult> {
  const state = await NetInfo.fetch();
  const offlineReason = classifyOfflineReason(state);
  if (offlineReason) {
    return {
      synced: 0,
      failed: 0,
      outcome: "offline",
      reason: offlineReason,
      delayed: 0,
      deadLettered: 0,
    };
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
        outcome: "aborted",
        reason: "session_changed",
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
  const replayedRevisions = new Map<string, string>();

  for (const operation of operations) {
    if (!isOutboxOperationDue(operation.next_attempt_at, now)) {
      delayed += 1;
      break;
    }

    try {
      await ownerGuard.assertActive();
      const body = operation.entity === "walkthrough" && operation.operation === "update"
        ? await beginWalkthroughRename(ownerId, operation.id)
        : operation.payload;
      if (body === null) continue;
      const payload = parseQueuedPayload(body);
      if (operation.entity === "annotation") {
        const mutation = payload as { mutationId: string; walkthrough_id: string; operation: Record<string, unknown> };
        const { error } = await replayClient.rpc("mutate_saved_annotations", {
          p_walkthrough_id: mutation.walkthrough_id,
          p_mutation_id: mutation.mutationId,
          p_operations: [mutation.operation],
        });
        await ownerGuard.assertActive();
        if (error) throw error;
        await markOutboxSynced(operation.id);
        synced += 1;
        continue;
      }
      const plan = buildOutboxReplayPlan({
        entity: operation.entity,
        entityId: operation.entity_id,
        operation: operation.operation,
        payload,
        version: operation.version,
      });
      const replay = await replayOutboxPlan(
        plan,
        operation.id,
        replayClient,
        ownerGuard,
        accessToken,
        ownerId,
        replayedRevisions.get(revisionKey(plan.entity, plan.entityId)),
      );

      await ownerGuard.assertActive();
      if (replay.error) {
        throw replay.error;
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
      } else if (replay.revisionTarget) {
        await markOutboxSynced(operation.id, replay.revisionTarget);
        replayedRevisions.set(
          revisionKey(plan.entity, plan.entityId),
          replay.revisionTarget.updatedAt,
        );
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
      break;
    }
  }

  if (aborted) {
    return {
      synced,
      failed,
      outcome: "aborted",
      reason: "session_changed",
      delayed,
      deadLettered,
    };
  }
  if (isMobileFeatureOn("multi-device-recording")) {
    // Which device made each recording, and how loud it was, once the
    // recording's audio has reached the server. Never holds up the sync.
    await flushRecordingTraces({
      accessToken,
      isUploaded: async (recordingId) =>
        (await getLocalAudioRecording(recordingId))?.upload_state === "attached",
    }).catch(() => undefined);
  }
  return {
    synced,
    failed,
    outcome: "completed",
    reason: null,
    delayed,
    deadLettered,
  };
}

function classifyOfflineReason(state: {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}): SyncOutboxOfflineReason | null {
  if (state.isConnected !== true) return "no_connection";
  if (state.isInternetReachable === false) return "no_internet";
  return null;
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
  knownRevision?: string,
): Promise<{
  error: unknown | null;
  revisionTarget?: EntityRevisionOutboxTarget;
}> {
  switch (plan.action) {
    case "insert": {
      assertQueuedOwner(plan.payload, ownerId);
      if (plan.entity === "walkthrough") {
        await ownerGuard.assertActive();
        // ON CONFLICT needs SELECT permission on the proposed row. The read
        // policy checks whether the walkthrough exists, so a first upsert fails.
        const { error } = await replayClient.from("walkthroughs").insert(plan.payload);
        if (error?.code !== "23505") return { error };

        const query = replayClient.from("walkthroughs").select("id")
          .eq("id", plan.entityId).eq("owner_id", ownerId).is("deleted_at", null);
        if (typeof plan.payload.client_id === "string") query.eq("client_id", plan.payload.client_id);
        const existing = await query.maybeSingle();
        return { error: existing.error ?? (existing.data ? null : error) };
      }
      const identity = insertIdentity(plan.payload);
      const protectsExistingRow = Boolean(identity && isRevisionedEntity(plan.entity));
      if (identity && isRevisionedEntity(plan.entity)) {
        await validateInsertRelationships(plan, replayClient, identity);
      }
      await ownerGuard.assertActive();
      const result = await replayClient
        .from(plan.table)
        .upsert(plan.payload, {
          onConflict: "id",
          ...(protectsExistingRow ? { ignoreDuplicates: true } : {}),
        });
      if (result.error) return { error: result.error };
      if (!identity || !isRevisionedEntity(plan.entity)) {
        return { error: null };
      }
      const remote = await loadScopedRemoteRow({
        replayClient,
        table: plan.table,
        entityId: plan.entityId,
        identity,
        selectedFields: Object.keys(plan.payload),
      });
      if (remote.deleted_at !== null || !patchMatchesRemote(plan.payload, remote)) {
        throw replayConflict(
          "The remote row with this offline insert id contains different data.",
        );
      }
      return {
        error: null,
        revisionTarget: revisionTarget({
          entity: plan.entity,
          entityId: plan.entityId,
          remote,
          previousBaseUpdatedAt: null,
        }),
      };
    }
    case "update":
      await ownerGuard.assertActive();
      if (plan.entity === "walkthrough") {
        return replayWalkthroughRename(plan, replayClient, plan.baseName);
      }
      return replayScopedUpdate(plan, replayClient, knownRevision);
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
        const payloadMode = (plan.payload as Record<string, unknown>)["mode"];
        await deleteMobileAudioRecording({
          accessToken,
          walkthroughId,
          recordingId: plan.entityId,
          mode: isRecordingDeletionMode(payloadMode) ? payloadMode : undefined,
        });
        return { error: null };
      }
      if (plan.identity && plan.deletedAt && isRevisionedEntity(plan.entity)) {
        return replayScopedDelete(
          {
            ...plan,
            identity: plan.identity,
            deletedAt: plan.deletedAt,
          },
          replayClient,
          knownRevision,
        );
      }
      return {
        error: createOutboxReplayError(
          "unsupported_action",
          `Delete outbox replay is not supported for ${plan.entity}.`,
        ),
      };
    case "upload":
      if (plan.unsupportedReason) {
        throw createOutboxReplayError("unsupported_upload", plan.unsupportedReason);
      }
      if (plan.entity === "audioRecording") {
        return replayAudioRecordingUpload(plan, outboxId, ownerGuard, ownerId);
      }
      return replayMediaAssetUpload(
        plan,
        outboxId,
        replayClient,
        ownerGuard,
        ownerId,
      );
  }
}

// A rename lands only while the web still has the name it replaced. If the
// walkthrough was renamed on the web since, it needs attention instead of
// quietly overwriting the newer name. Other web changes (page order, marks)
// don't block it.
async function replayWalkthroughRename(
  plan: OutboxUpdateReplayPlan,
  replayClient: ReplaySupabaseClient,
  baseName: unknown,
): Promise<{ error: unknown | null }> {
  const name = plan.patch.name;
  if (typeof name !== "string") {
    throw createOutboxReplayError("malformed_payload", "Rename is missing its name.");
  }
  if (typeof baseName !== "string") {
    throw createOutboxReplayError("malformed_payload", "Rename is missing the name it replaces.");
  }
  const { data: remote, error: readError } = (await replayClient
    .from("walkthroughs")
    .select("id,name,deleted_at")
    .eq("id", plan.entityId)
    .maybeSingle()) as unknown as {
    data: { id: string; name: string; deleted_at: string | null } | null;
    error: unknown | null;
  };
  if (readError) return { error: readError };
  if (!remote || remote.id !== plan.entityId || remote.deleted_at) {
    throw replayConflict("The walkthrough is no longer available to the active account.");
  }
  if (remote.name === name) return { error: null };
  if (remote.name !== baseName) {
    throw replayConflict("The walkthrough was renamed on the web after this rename was made.");
  }
  const { data, error } = (await replayClient
    .from("walkthroughs")
    .update({ name })
    .eq("id", plan.entityId)
    .eq("name", baseName)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle()) as unknown as { data: { id: string } | null; error: unknown | null };
  if (error) return { error };
  if (!data) {
    throw replayConflict(
      "The walkthrough could not be renamed by this account, or it was renamed while this synced.",
    );
  }
  return { error: null };
}

async function replayScopedUpdate(
  plan: OutboxUpdateReplayPlan,
  replayClient: ReplaySupabaseClient,
  knownRevision?: string,
) {
  await assertAccessibleWalkthrough(replayClient, plan.identity.walkthroughId);
  if (plan.entity === "nodes") {
    await assertNodeTypeAvailable(
      replayClient,
      plan.patch.node_type_id,
      plan.identity.walkthroughId,
    );
  }
  const remote = await loadScopedRemoteRow({
    replayClient,
    table: plan.table,
    entityId: plan.entityId,
    identity: plan.identity,
    selectedFields: Object.keys(plan.patch),
  });
  const baseUpdatedAt = knownRevision ?? plan.identity.baseUpdatedAt;
  const decision = decideOutboxMutationReplay({
    operation: "update",
    baseUpdatedAt: baseUpdatedAt ?? null,
    remoteUpdatedAt: remote.updated_at,
    remoteDeletedAt: remote.deleted_at,
    mutationAlreadyApplied: patchMatchesRemote(plan.patch, remote),
  });
  if (decision === "accept_duplicate") {
    return {
      error: null,
      revisionTarget: revisionTarget({
        entity: plan.entity,
        entityId: plan.entityId,
        remote,
        previousBaseUpdatedAt: baseUpdatedAt ?? null,
      }),
    };
  }
  if (decision === "conflict" || !baseUpdatedAt) {
    throw replayConflict("The remote row changed after this offline edit was based.");
  }

  const { data, error } = await replayClient
    .from(plan.table)
    .update(plan.patch)
    .eq("id", plan.entityId)
    .eq("walkthrough_id", plan.identity.walkthroughId)
    .eq("updated_at", baseUpdatedAt)
    .is("deleted_at", null)
    .select("updated_at,deleted_at")
    .maybeSingle();
  if (error) return { error };
  if (!data || typeof data.updated_at !== "string") {
    throw replayConflict("The remote row changed while this offline edit replayed.");
  }

  return {
    error: null,
    revisionTarget: {
      entity: normalizedRevisionEntity(plan.entity),
      entityId: plan.entityId,
      updatedAt: data.updated_at,
      previousBaseUpdatedAt: baseUpdatedAt,
      deletedAt: typeof data.deleted_at === "string" ? data.deleted_at : null,
    } satisfies EntityRevisionOutboxTarget,
  };
}

async function replayScopedDelete(
  plan: OutboxDeleteReplayPlan & {
    identity: OutboxMutationIdentity;
    deletedAt: string;
  },
  replayClient: ReplaySupabaseClient,
  knownRevision?: string,
) {
  await assertAccessibleWalkthrough(replayClient, plan.identity.walkthroughId);
  const remote = await loadScopedRemoteRow({
    replayClient,
    table: plan.table,
    entityId: plan.entityId,
    identity: plan.identity,
    selectedFields: [],
  });
  const baseUpdatedAt = knownRevision ?? plan.identity.baseUpdatedAt;
  const decision = decideOutboxMutationReplay({
    operation: "delete",
    baseUpdatedAt: baseUpdatedAt ?? null,
    remoteUpdatedAt: remote.updated_at,
    remoteDeletedAt: remote.deleted_at,
    mutationAlreadyApplied: false,
  });
  let updatedAt: string;
  let deletedAt: string;

  if (decision === "accept_duplicate" && typeof remote.deleted_at === "string") {
    updatedAt = remote.updated_at;
    deletedAt = remote.deleted_at;
  } else {
    if (decision === "conflict" || !baseUpdatedAt) {
      throw replayConflict("The remote row changed before this offline delete replayed.");
    }
    const { data, error } = await replayClient
      .from(plan.table)
      .update({ deleted_at: plan.deletedAt })
      .eq("id", plan.entityId)
      .eq("walkthrough_id", plan.identity.walkthroughId)
      .eq("updated_at", baseUpdatedAt)
      .is("deleted_at", null)
      .select("updated_at,deleted_at")
      .maybeSingle();
    if (error) return { error };
    if (
      !data ||
      typeof data.updated_at !== "string" ||
      typeof data.deleted_at !== "string"
    ) {
      throw replayConflict("The remote row changed while this offline delete replayed.");
    }
    updatedAt = data.updated_at;
    deletedAt = data.deleted_at;
  }

  if (plan.entity === "nodes") {
    const dependentError = await tombstoneNodeDependents(
      replayClient,
      plan,
      deletedAt,
    );
    if (dependentError) return { error: dependentError };
  }

  return {
    error: null,
    revisionTarget: {
      entity: normalizedRevisionEntity(plan.entity),
      entityId: plan.entityId,
      updatedAt,
      previousBaseUpdatedAt: baseUpdatedAt,
      deletedAt,
    } satisfies EntityRevisionOutboxTarget,
  };
}

async function tombstoneNodeDependents(
  replayClient: ReplaySupabaseClient,
  plan: OutboxDeleteReplayPlan & { identity: OutboxMutationIdentity },
  deletedAt: string,
) {
  for (const table of ["notes", "media_assets", "audio_ranges"] as const) {
    const result = await replayClient
      .from(table)
      .update({ deleted_at: deletedAt })
      .eq("node_id", plan.entityId)
      .eq("walkthrough_id", plan.identity.walkthroughId)
      .is("deleted_at", null);
    if (result.error) return result.error;
  }
  return null;
}

async function loadScopedRemoteRow(input: {
  replayClient: ReplaySupabaseClient;
  table: OutboxReplayPlan["table"];
  entityId: string;
  identity: Pick<OutboxMutationIdentity, "walkthroughId">;
  selectedFields: string[];
}) {
  const fields = [
    "id",
    "walkthrough_id",
    "updated_at",
    "deleted_at",
    ...input.selectedFields,
  ];
  const query = input.replayClient
    .from(input.table)
    .select([...new Set(fields)].join(","))
    .eq("id", input.entityId)
    .maybeSingle();
  const { data, error } = (await query) as unknown as {
    data: Record<string, unknown> | null;
    error: unknown | null;
  };
  if (error) throw error;
  if (!data) {
    throw replayConflict("The remote row is missing or unavailable to this account.");
  }
  if (
    data.id !== input.entityId ||
    data.walkthrough_id !== input.identity.walkthroughId
  ) {
    throw replayConflict("The remote row does not match the queued row and walkthrough.");
  }
  if (typeof data.updated_at !== "string") {
    throw replayConflict("The remote row has no usable concurrency revision.");
  }
  return data as Record<string, unknown> & {
    updated_at: string;
    deleted_at: string | null;
  };
}

async function assertAccessibleWalkthrough(
  replayClient: ReplaySupabaseClient,
  walkthroughId: string,
) {
  const { data, error } = await replayClient
    .from("walkthroughs")
    .select("id")
    .eq("id", walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.id !== walkthroughId) {
    throw replayConflict(
      "The walkthrough is no longer available to the active account.",
    );
  }
}

function patchMatchesRemote(
  patch: Record<string, unknown>,
  remote: Record<string, unknown>,
) {
  return Object.entries(patch).every(([field, value]) =>
    remoteValuesEqual(value, remote[field]),
  );
}

// Node coordinates are numeric(8,5), so the server rounds what the phone sent
// to 5 decimals (a change of up to 0.000005). Changes queued before the phone
// rounded its own values still carry full precision.
const REMOTE_NUMBER_TOLERANCE = 0.00001;

function remoteValuesEqual(expected: unknown, actual: unknown) {
  if (typeof expected === "number" && typeof actual === "number") {
    return Math.abs(expected - actual) < REMOTE_NUMBER_TOLERANCE;
  }
  return Object.is(expected, actual);
}

function insertIdentity(
  payload: Record<string, unknown>,
): { ownerId: string; walkthroughId: string } | null {
  if (
    typeof payload.owner_id !== "string" ||
    typeof payload.walkthrough_id !== "string"
  ) {
    return null;
  }
  return {
    ownerId: payload.owner_id,
    walkthroughId: payload.walkthrough_id,
  };
}

async function validateInsertRelationships(
  plan: OutboxInsertReplayPlan,
  replayClient: ReplaySupabaseClient,
  identity: Pick<OutboxMutationIdentity, "walkthroughId">,
) {
  if (plan.entity === "nodes") {
    const floorId = plan.payload.floor_id;
    if (typeof floorId === "string") {
      await assertScopedRelationship({
        replayClient,
        table: "floors",
        id: floorId,
        walkthroughId: identity.walkthroughId,
        label: "floor",
      });
    }
    await assertNodeTypeAvailable(
      replayClient,
      plan.payload.node_type_id,
      identity.walkthroughId,
    );
    return;
  }

  if (mobileRevisionEntityFor(plan.entity) === "noteBlock") {
    const floorId = plan.payload.floor_id;
    if (typeof floorId === "string") {
      await assertScopedRelationship({
        replayClient,
        table: "floors",
        id: floorId,
        walkthroughId: identity.walkthroughId,
        label: "floor",
      });
    }
    const nodeId = plan.payload.node_id;
    if (typeof nodeId === "string") {
      await assertScopedRelationship({
        replayClient,
        table: "nodes",
        id: nodeId,
        walkthroughId: identity.walkthroughId,
        label: "node",
      });
    }
  }
}

/**
 * Same rule as the web's node actions: a Category must be visible to this
 * account and be either shared (no walkthrough) or made for this walkthrough.
 */
async function assertNodeTypeAvailable(
  replayClient: ReplaySupabaseClient,
  nodeTypeId: unknown,
  walkthroughId: string,
) {
  if (typeof nodeTypeId !== "string") return;
  const { data, error } = await replayClient
    .from("node_types")
    .select("id,walkthrough_id")
    .eq("id", nodeTypeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (
    !data ||
    data.id !== nodeTypeId ||
    (data.walkthrough_id !== null && data.walkthrough_id !== walkthroughId)
  ) {
    throw createOutboxReplayError(
      "payload_mismatch",
      "The queued Category is not available in this walkthrough.",
    );
  }
}

async function assertScopedRelationship(input: {
  replayClient: ReplaySupabaseClient;
  table: "floors" | "nodes";
  id: string;
  walkthroughId: string;
  label: "floor" | "node";
}) {
  const { data, error } = await input.replayClient
    .from(input.table)
    .select("id,walkthrough_id")
    .eq("id", input.id)
    .eq("walkthrough_id", input.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (
    !data ||
    data.id !== input.id ||
    data.walkthrough_id !== input.walkthroughId
  ) {
    throw createOutboxReplayError(
      "payload_mismatch",
      `The queued ${input.label} is not available in this walkthrough.`,
    );
  }
}

function assertQueuedOwner(payload: Record<string, unknown>, ownerId: string) {
  if (payload.owner_id === undefined) return;
  if (typeof payload.owner_id !== "string") {
    throw createOutboxReplayError(
      "malformed_payload",
      "Insert outbox payload has an invalid owner_id.",
    );
  }
  assertIdentityOwner(payload.owner_id, ownerId);
}

function assertIdentityOwner(queuedOwnerId: string, activeOwnerId: string) {
  if (queuedOwnerId !== activeOwnerId) {
    throw createOutboxReplayError(
      "payload_mismatch",
      "Outbox payload owner does not match the active account.",
    );
  }
}

function isRevisionedEntity(entity: string) {
  return mobileRevisionEntityFor(entity) !== null;
}

function normalizedRevisionEntity(entity: string): "nodes" | "noteBlock" {
  const normalized = mobileRevisionEntityFor(entity);
  if (!normalized) {
    throw createOutboxReplayError(
      "unsupported_entity",
      `Outbox entity ${entity} does not carry a replay revision.`,
    );
  }
  return normalized;
}

function revisionTarget(input: {
  entity: string;
  entityId: string;
  remote: { updated_at: string; deleted_at: string | null };
  previousBaseUpdatedAt: string | null;
}): EntityRevisionOutboxTarget {
  return {
    entity: normalizedRevisionEntity(input.entity),
    entityId: input.entityId,
    updatedAt: input.remote.updated_at,
    previousBaseUpdatedAt: input.previousBaseUpdatedAt,
    deletedAt: input.remote.deleted_at,
  };
}

function revisionKey(entity: string, entityId: string) {
  const normalized = mobileRevisionEntityFor(entity) ?? entity;
  return `${normalized}:${entityId}`;
}

function replayConflict(message: string) {
  return createOutboxReplayError("conflict", message);
}

async function replayAudioRecordingUpload(
  plan: Extract<OutboxReplayPlan, { action: "upload" }>,
  outboxId: string,
  ownerGuard: SyncOwnerGuard,
  ownerId: string,
) {
  const payload = normalizeAudioRecordingUploadPayload(plan.payload);
  assertIdentityOwner(payload.owner_id, ownerId);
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
  ownerId: string,
) {
  const payload = normalizeMediaAssetUploadPayload(plan.payload);
  assertIdentityOwner(payload.owner_id, ownerId);
  if (payload.node_id) {
    await assertScopedRelationship({
      replayClient,
      table: "nodes",
      id: payload.node_id,
      walkthroughId: payload.walkthrough_id,
      label: "node",
    });
    await ownerGuard.assertActive();
  }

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

type SyncOutboxOfflineReason = "no_connection" | "no_internet";

type SyncOutboxCounts = {
  synced: number;
  failed: number;
  delayed: number;
  deadLettered: number;
};

export type SyncOutboxResult = SyncOutboxCounts &
  (
    | { outcome: "completed"; reason: null }
    | { outcome: "offline"; reason: SyncOutboxOfflineReason }
    | { outcome: "aborted"; reason: "session_changed" }
  );
