import { isLiveRecording } from "@/lib/stale-recordings";
import { parsePageOrder } from "@/lib/page-order";
import { createClient } from "@/utils/supabase/server";
import { readCuePages } from "@/lib/transcript-cue-pages";
import { resolveWalkthroughAccess } from "@/lib/walkthrough-access";
import { loadAudioRanges } from "./details-audio";
import { loadImportedPdfAnnotationEditsByAssetPage } from "./details-annotations";
import {
  detailsQueryErrorSummary,
  logDetailsQueryErrors,
  WalkthroughFloorsLoadError,
} from "./details-errors";

export { WalkthroughFloorsLoadError };
import {
  loadTranscriptMetadata,
  TRANSCRIPT_METADATA_SELECT,
  type RawTranscriptRow,
} from "./details-transcripts";
import { loadOwnerCategoriesInUse } from "./owner-categories";
import {
  leaveArchivedTemplates,
  loadScopedNodeTypes,
  loadTemplatesForNodeTypes,
} from "./details-templates";
import {
  mapAudioRecordings,
  mapMedia,
  mapNodes,
  mapNotes,
  partitionMedia,
  partitionNotes,
  recordingStartedAtMap,
  type RawMedia,
  type RawNode,
  type RawNote,
} from "./details-mappers";
import { createStorageUrlSigner } from "./storage-urls";
import { loadSuiteFields, withSuiteFields } from "./suite-fields";
import { loadNodeOffsets, nodeDroppedAtMs } from "@/lib/node-drop";
import { loadRecordingDeviceFields } from "@/lib/device-recordings";
import { isWebFeatureOn } from "@/lib/release-channel";
import type {
  WalkthroughDetails,
  WalkthroughRest,
  FloorRecord,
  ShareRecord,
  AudioRecordingRecord,
  NodeContentAudit,
} from "./types";
import {
  floorAssetPreviewProxyUrl,
  walkthroughFirstPagePreviewProxyUrl,
} from "./floor-asset-proxy-url";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type ContentMediaRow = {
  kind: "photo" | "video" | "audio";
  node_id: string | null;
};

type ContentNoteRow = {
  node_id: string | null;
};

function buildNodeContentAudit({
  mediaRows,
  noteRows,
}: {
  mediaRows: ContentMediaRow[];
  noteRows: ContentNoteRow[];
}): Record<string, NodeContentAudit> {
  const audit: Record<string, NodeContentAudit> = {};
  const getEntry = (nodeId: string) =>
    (audit[nodeId] ??= { mediaCount: 0, audioCount: 0, hasNotes: false });

  for (const media of mediaRows) {
    if (!media.node_id) continue;
    const entry = getEntry(media.node_id);
    if (media.kind === "audio") entry.audioCount += 1;
    else entry.mediaCount += 1;
  }
  for (const note of noteRows) {
    if (!note.node_id) continue;
    getEntry(note.node_id).hasNotes = true;
  }
  return audit;
}

// Nodes, media and notes are read in pages: Supabase cuts each answer at
// 1,000 rows without an error, so a big walk opened with Nodes and photos
// missing (#803). The id keeps equal sort keys from skipping a row.
function readMediaRows(supabase: SupabaseServerClient, walkthroughId: string) {
  return readCuePages<RawMedia>((start, end) =>
    supabase
      .from("media_assets")
      .select(
        "id,kind,node_id,captured_at_ms,storage_path,created_during_recording_id,updated_at",
      )
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("captured_at_ms", { ascending: true })
      .order("id")
      .range(start, end),
  );
}

// RLS controls collaborator visibility; do not add owner-only filtering.
function readNoteRows(supabase: SupabaseServerClient, walkthroughId: string) {
  return readCuePages<RawNote>((start, end) =>
    supabase
      .from("notes")
      .select(
        "id,node_id,floor_id,walkthrough_id,input_kind,text,version,updated_at,created_during_recording_id",
      )
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .order("id")
      .range(start, end),
  );
}

function readShareRows(supabase: SupabaseServerClient, walkthroughId: string) {
  return supabase
    .from("walkthrough_shares")
    .select("id,invitee_email,role,revoked_at")
    .eq("walkthrough_id", walkthroughId)
    .order("created_at");
}

function readAudioRecordingRows(supabase: SupabaseServerClient, walkthroughId: string) {
  return supabase
    .from("audio_recordings")
    .select(
      "id,duration_ms,storage_path,started_at,ended_at,paused_at,paused_duration_ms",
    )
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .order("started_at", { ascending: false });
}

function readTranscriptRows(supabase: SupabaseServerClient, walkthroughId: string) {
  return supabase
    .from("transcripts")
    .select(TRANSCRIPT_METADATA_SELECT)
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
}

function pickRecordings(recordings: AudioRecordingRecord[]) {
  // A take open over three hours was left by a crashed tab (KAL-820).
  const now = new Date();
  return {
    activeRecording: recordings.find((r) => isLiveRecording(r, now)) ?? null,
    latestCompletedRecording: recordings.find((r) => r.ended_at !== null) ?? null,
  };
}

function hasCleanedTranscriptFor(
  transcripts: { kind: string; recording_id: string | null }[],
  latestCompletedRecording: AudioRecordingRecord | null,
) {
  return transcripts.some(
    (t) =>
      t.kind === "cleaned" &&
      (!latestCompletedRecording ||
        t.recording_id === latestCompletedRecording.id),
  );
}

const FLOOR_ASSET_FIELDS = "id,kind,format,storage_path,original_filename,width,height,source_asset_id,deleted_at";

// Embedded relations inherit PostgREST's row limit (supabase/config.toml).
// Only re-read a floor if that limit was reached or its active file is missing.
async function completeFloorAssets(
  supabase: Awaited<ReturnType<typeof createClient>>,
  walkthroughId: string,
  floor: FloorRecord,
): Promise<FloorRecord> {
  const embedded = floor.floor_assets ?? [];
  if (embedded.length < 1000 && (!floor.active_asset_id || embedded.some(asset => asset.id === floor.active_asset_id))) {
    return floor;
  }
  const assets: FloorRecord["floor_assets"] = [];
  const seen = new Set<string>();
  let expected: number | null = null;
  const pageSize = 500;
  for (;;) {
    const { data, count, error } = await supabase
      .from("floor_assets")
      .select(FLOOR_ASSET_FIELDS, { count: "exact" })
      .eq("walkthrough_id", walkthroughId)
      .eq("floor_id", floor.id)
      .is("deleted_at", null)
      .order("id")
      .range(assets.length, assets.length + pageSize - 1);
    if (error) throw error;
    if (count === null || (expected !== null && expected !== count)) {
      throw new Error("Floor assets changed while loading");
    }
    expected = count;
    for (const asset of data ?? []) {
      if (seen.has(asset.id)) throw new Error("Floor assets changed while loading");
      seen.add(asset.id);
      assets.push(asset);
    }
    if (assets.length === count) return { ...floor, floor_assets: assets };
    if (!data?.length || assets.length > count) throw new Error("Incomplete floor assets");
  }
}

export async function getWalkthroughDetails(
  walkthroughId: string,
  options: { detailLevel?: "initial" | "full" } = {},
): Promise<WalkthroughDetails | null> {
  const detailLevel = options.detailLevel ?? "full";
  const includeSecondary = detailLevel === "full";
  const supabase = await createClient();
  // An email invite (#645) is tied to the account on its first open, so an
  // Editor invite can write. Best effort: a failure leaves read access.
  await claimWalkthroughInvites(supabase);
  const accessPromise = resolveWalkthroughAccess({ supabase, walkthroughId }).catch(
    () => null,
  );
  const walkthroughPromise = supabase
    .from("walkthroughs")
    .select("id,name,address,status,updated_at,owner_id,archived_at,page_order,page_order_revision")
    .eq("id", walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();

  // Capture every parallel query error so an RLS or embedded-resource failure
  // cannot silently become an empty viewer payload. Every read is protected by
  // RLS, so starting them alongside the summary avoids a serialized network
  // round trip without widening access for missing or unauthorized ids.
  const scopedNodeTypesPromise = loadScopedNodeTypes({
    supabase,
    walkthroughId,
  });
  const importedPdfAnnotationEditsPromise =
    loadImportedPdfAnnotationEditsByAssetPage({ supabase, walkthroughId });
  const mediaDetailsPromise = includeSecondary
    ? readMediaRows(supabase, walkthroughId)
    : readCuePages<ContentMediaRow>((start, end) =>
        supabase
          .from("media_assets")
          .select("kind,node_id")
          .eq("walkthrough_id", walkthroughId)
          .is("deleted_at", null)
          .order("id")
          .range(start, end),
      );
  // Initial details still need lightweight note presence so smart-delete
  // cannot interpret deferred note bodies as an empty node.
  const noteDetailsPromise = includeSecondary
    ? readNoteRows(supabase, walkthroughId)
    : readCuePages<ContentNoteRow>((start, end) =>
        supabase
          .from("notes")
          .select("node_id")
          .eq("walkthrough_id", walkthroughId)
          .is("deleted_at", null)
          .order("id")
          .range(start, end),
      );

  const [
    { data: walkthrough, error },
    { data: floors, error: floorsErr },
    { data: shares, error: sharesErr },
    { data: nodes, error: nodesErr },
    { data: mediaAssets, error: mediaErr },
    { data: notes, error: notesErr },
    { data: audioRecordings, error: audioErr },
    { data: transcripts, error: transcriptsErr },
    { nodeTypes: readableNodeTypes, errors: nodeTypeErrors },
    importedPdfAnnotationEditsByAssetPage,
    suiteFields,
    nodeOffsets,
  ] = await Promise.all([
    walkthroughPromise,
    supabase
      .from("floors")
      // The explicit FK avoids PostgREST ambiguity when embedding floor assets.
      .select(
        `id,name,level_index,active_asset_id,floor_assets!floor_assets_floor_id_fkey(${FLOOR_ASSET_FIELDS})`,
      )
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("level_index"),
    includeSecondary
      ? readShareRows(supabase, walkthroughId)
      : Promise.resolve({ data: [], error: null }),
    readCuePages<RawNode>((start, end) =>
      supabase
        .from("nodes")
        .select(
          "id,floor_id,node_type_id,title,page_index,x_pct,y_pct,updated_at,created_at,created_during_recording_id",
        )
        .eq("walkthrough_id", walkthroughId)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .order("id")
        .range(start, end),
    ),
    mediaDetailsPromise,
    noteDetailsPromise,
    readAudioRecordingRows(supabase, walkthroughId),
    includeSecondary
      ? readTranscriptRows(supabase, walkthroughId)
      : Promise.resolve({ data: [], error: null }),
    scopedNodeTypesPromise,
    importedPdfAnnotationEditsPromise,
    isWebFeatureOn("suite")
      ? loadSuiteFields({ supabase, walkthroughId })
      : Promise.resolve(null),
    loadNodeOffsets(supabase, walkthroughId),
  ]);

  if (error || !walkthrough) {
    console.error("Failed to load walkthrough", error);
    return null;
  }

  // A transient floors query error must never masquerade as a 0-floor
  // walkthrough (which shows the empty/delete prompt and freezes the tab).
  if (floorsErr) {
    logDetailsQueryErrors(walkthroughId, { floorsErr });
    throw new WalkthroughFloorsLoadError(walkthroughId, floorsErr);
  }

  const storageUrlSigner = createStorageUrlSigner(supabase);
  // A floor gets its plan once the file is there. Until then, or when the page
  // that sent it was closed, it was an empty grey page beside the real ones.
  const allFloors = (floors as FloorRecord[] | null) ?? [];
  const floorsWithPlan = allFloors.filter((floor) => floor.active_asset_id);
  const floorRows = await Promise.all(
    (floorsWithPlan.length ? floorsWithPlan : allFloors).map(floor => completeFloorAssets(supabase, walkthroughId, floor)),
  ).catch(cause => {
    logDetailsQueryErrors(walkthroughId, { floorsErr: cause });
    throw new WalkthroughFloorsLoadError(walkthroughId, cause);
  });
  const firstDisplayedFloor = floorRows.find(
    (floor) =>
      floor.active_asset_id &&
      floor.floor_assets.some(
        (asset) => asset.id === floor.active_asset_id && asset.deleted_at == null,
      ),
  );
  const firstDisplayedSourceId = firstDisplayedFloor?.active_asset_id ?? null;
  const floorsWithUrlsPromise = Promise.all(
    floorRows.map(async (floor) => {
      const previewBySourceId = new Map(
        (floor.floor_assets ?? [])
          .filter(
            (asset) =>
              asset.deleted_at == null &&
              asset.kind === "raster" &&
              asset.format === "jpeg" &&
              asset.original_filename === "first-page.jpg" &&
              asset.source_asset_id &&
              asset.width &&
              asset.height,
          )
          .map((asset) => [asset.source_asset_id!, asset]),
      );
      const sourceAssets = (floor.floor_assets ?? []).filter(
        (asset) =>
          asset.deleted_at == null &&
          !(
            asset.kind === "raster" &&
            asset.format === "jpeg" &&
            asset.original_filename === "first-page.jpg"
          ),
      );
      return {
        ...floor,
        floor_assets: await Promise.all(
          sourceAssets.map(async (asset) => {
            const signed =
              await storageUrlSigner.signedAssetUrlWithExpiry(asset);
            const persistedPreview = previewBySourceId.get(asset.id);
            return {
              ...asset,
              signedUrl: signed.signedUrl,
              signedUrlExpiresAt: signed.signedUrlExpiresAt,
              preview: persistedPreview
                ? {
                    assetId: persistedPreview.id,
                    url:
                      floor.id === firstDisplayedFloor?.id &&
                      asset.id === firstDisplayedSourceId
                        ? walkthroughFirstPagePreviewProxyUrl(walkthroughId)
                        : floorAssetPreviewProxyUrl(asset.id),
                    width: persistedPreview.width!,
                    height: persistedPreview.height!,
                  }
                : null,
            };
          }),
        ),
      };
    }),
  );
  const nodeTypeIconUrlsPromise =
    storageUrlSigner.attachNodeTypeIconUrls(readableNodeTypes);
  const templatesPromise = loadTemplatesForNodeTypes({
    supabase,
    nodeTypes: readableNodeTypes,
  });
  // A failed read is an error to log, not a Category this reader may not see.
  const ownerCategoriesPromise = Object.values(nodeTypeErrors).some(Boolean)
    ? Promise.resolve([])
    : loadOwnerCategoriesInUse({ walkthroughId, nodes: nodes ?? [], nodeTypes: readableNodeTypes });
  const [floorsWithUrls, , { templates: templateRows, archivedTemplateIds, templatesErr }, ownerCategories] =
    await Promise.all([
      floorsWithUrlsPromise,
      nodeTypeIconUrlsPromise,
      templatesPromise,
      ownerCategoriesPromise,
    ]);
  const nodeTypeRows = [...readableNodeTypes, ...ownerCategories];

  const queryErrors = {
    floorsErr,
    sharesErr,
    nodesErr,
    ...nodeTypeErrors,
    templatesErr,
    mediaErr,
    notesErr,
    audioErr,
    transcriptsErr,
  };
  logDetailsQueryErrors(walkthroughId, queryErrors);

  const recordingStartedAtById = recordingStartedAtMap(
    (audioRecordings as AudioRecordingRecord[] | null) ?? [],
  );

  const recordingById = new Map(
    ((audioRecordings as AudioRecordingRecord[] | null) ?? []).map((item) => [item.id, item]),
  );
  const rawNodeById = new Map(((nodes as RawNode[] | null) ?? []).map((row) => [row.id, row]));
  const baseNodes = mapNodes(
    nodes as RawNode[] | null,
    recordingStartedAtById,
  ).map((node) => {
    if (!node.created_during_recording_id) return node;
    const droppedAtMs = nodeDroppedAtMs({
      offsetMs: nodeOffsets.get(node.id),
      createdAt: rawNodeById.get(node.id)?.created_at,
      recording: recordingById.get(node.created_during_recording_id),
    });
    return droppedAtMs === null ? node : { ...node, droppedAtMs };
  });
  const mappedNodes = suiteFields
    ? withSuiteFields(baseNodes, suiteFields.nodeFields)
    : baseNodes;

  const allMedia = includeSecondary
    ? await mapMedia(
        mediaAssets as RawMedia[] | null,
        recordingStartedAtById,
        storageUrlSigner.signedMediaUrlWithExpiry,
      )
    : [];

  const { nodeMedia, nodeAudio, globalMedia } = partitionMedia(allMedia);

  const allNotes = includeSecondary
    ? mapNotes(notes as RawNote[] | null, recordingStartedAtById)
    : [];
  const { nodeNotes, walkthroughNotes } = partitionNotes(allNotes);
  const nodeContentAudit = buildNodeContentAudit({
    mediaRows: (mediaAssets as ContentMediaRow[] | null) ?? [],
    noteRows: (notes as ContentNoteRow[] | null) ?? [],
  });
  const nodeContentAuditComplete = !mediaErr && !notesErr;

  if (process.env.NODE_ENV !== "production") {
    console.log("[getWalkthroughDetails] result", {
      walkthroughId,
      floorsCount: floorRows.length,
      floorAssetsTotal: floorRows.reduce(
        (n, f) => n + (f.floor_assets?.length ?? 0),
        0,
      ),
      nodesCount: mappedNodes.length,
      nodeMediaCount: Object.values(nodeMedia).reduce(
        (n, arr) => n + arr.length,
        0,
      ),
      nodeAudioCount: Object.values(nodeAudio).reduce(
        (n, arr) => n + arr.length,
        0,
      ),
      nodeNotesCount: Object.keys(nodeNotes).length,
      hasWalkthroughNotes: walkthroughNotes !== null,
      errors: {
        ...detailsQueryErrorSummary(queryErrors),
      },
    });
  }

  const recordingsList = await withDeviceFields(
    supabase,
    walkthroughId,
    mapAudioRecordings((audioRecordings as AudioRecordingRecord[] | null) ?? []),
  );
  const { activeRecording, latestCompletedRecording } = pickRecordings(recordingsList);

  // Initial canvas data does not need range rows; full details hydrate them
  // after the first viewer stage is interactive.
  const playbackRecordingId =
    latestCompletedRecording?.id ?? activeRecording?.id ?? null;
  const audioRanges = includeSecondary
    ? await loadAudioRanges({
        supabase,
        walkthroughId,
        playbackRecordingId,
      })
    : [];
  const transcriptRows = (transcripts as RawTranscriptRow[] | null) ?? [];
  const transcriptList = loadTranscriptMetadata(transcriptRows);
  const hasCleanedTranscript = hasCleanedTranscriptFor(transcriptList, latestCompletedRecording);

  const { page_order: rawPageOrder, page_order_revision: rawPageOrderRevision, archived_at: archivedAt, ...walkthroughSummary } =
    walkthrough as typeof walkthrough & { page_order?: unknown; page_order_revision?: unknown; archived_at?: string | null };
  const access = await accessPromise;
  return {
    ...walkthroughSummary,
    // A Viewer invite opens the walk read-only; an Editor invite edits but
    // doesn't share (#645).
    ...(access && access.canRead && !access.canWrite
      ? { viewerAccess: "view" as const }
      : access?.actorRole === "editor"
        ? { viewerAccess: "edit" as const }
        : {}),
    ...(access?.lock ? { lock: access.lock } : {}),
    pageOrder: parsePageOrder(rawPageOrder) ?? [],
    ...(archivedAt ? { archivedAt } : {}),
    pageOrderRevision:
      typeof rawPageOrderRevision === "number" && Number.isSafeInteger(rawPageOrderRevision)
        ? rawPageOrderRevision
        : 0,
    detailLevel,
    ...(suiteFields ? { pageLocations: suiteFields.pageLocations } : {}),
    nodeContentAudit,
    nodeContentAuditComplete,
    floors: floorsWithUrls,
    shares: (shares as ShareRecord[] | null) ?? [],
    nodes: mappedNodes,
    nodeTypes: leaveArchivedTemplates(nodeTypeRows, archivedTemplateIds),
    templates: templateRows,
    mediaAssets: allMedia,
    notes: allNotes,
    audioRecordings: recordingsList,
    transcripts: transcriptList,
    // KAL-183 — recording-heavy transcript detail is loaded only when the
    // workspace opens a selected recording.
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    nodeMedia,
    nodeAudio,
    globalMedia,
    nodeNotes,
    walkthroughNotes,
    activeRecording,
    latestCompletedRecording,
    hasCleanedTranscript,
    audioRanges,
    // Annotation stroke JSON remains page-scoped and loads on demand.
    annotationsByPage: {},
    importedPdfAnnotationEditsByAssetPage,
  };
}

/**
 * What an open walk still lacks after its "initial" load: attachments, note
 * texts, shares and transcripts. The page keeps the plans, Nodes, Categories
 * and page order it has, so a second "full" load read all of those again, and
 * signed every plan link again, only to throw them away (KAL-982).
 */
export async function getWalkthroughRest(
  walkthroughId: string,
): Promise<WalkthroughRest | null> {
  const supabase = await createClient();
  const [
    { data: walkthrough, error },
    { data: shares, error: sharesErr },
    { data: mediaAssets, error: mediaErr },
    { data: notes, error: notesErr },
    { data: audioRecordings, error: audioErr },
    { data: transcripts, error: transcriptsErr },
  ] = await Promise.all([
    supabase
      .from("walkthroughs")
      .select("id")
      .eq("id", walkthroughId)
      .is("deleted_at", null)
      .maybeSingle(),
    readShareRows(supabase, walkthroughId),
    readMediaRows(supabase, walkthroughId),
    readNoteRows(supabase, walkthroughId),
    readAudioRecordingRows(supabase, walkthroughId),
    readTranscriptRows(supabase, walkthroughId),
  ]);
  if (error || !walkthrough) {
    console.error("Failed to load walkthrough", error);
    return null;
  }
  logDetailsQueryErrors(walkthroughId, { sharesErr, mediaErr, notesErr, audioErr, transcriptsErr });

  const recordingRows = (audioRecordings as AudioRecordingRecord[] | null) ?? [];
  const recordingStartedAtById = recordingStartedAtMap(recordingRows);
  const allMedia = await mapMedia(
    mediaAssets as RawMedia[] | null,
    recordingStartedAtById,
    createStorageUrlSigner(supabase).signedMediaUrlWithExpiry,
  );
  const allNotes = mapNotes(notes as RawNote[] | null, recordingStartedAtById);
  const { activeRecording, latestCompletedRecording } = pickRecordings(
    mapAudioRecordings(recordingRows),
  );
  const transcriptList = loadTranscriptMetadata((transcripts as RawTranscriptRow[] | null) ?? []);
  return {
    id: walkthroughId,
    detailLevel: "rest",
    nodeContentAudit: buildNodeContentAudit({
      mediaRows: (mediaAssets as ContentMediaRow[] | null) ?? [],
      noteRows: (notes as ContentNoteRow[] | null) ?? [],
    }),
    nodeContentAuditComplete: !mediaErr && !notesErr,
    shares: (shares as ShareRecord[] | null) ?? [],
    mediaAssets: allMedia,
    notes: allNotes,
    transcripts: transcriptList,
    ...partitionMedia(allMedia),
    ...partitionNotes(allNotes),
    hasCleanedTranscript: hasCleanedTranscriptFor(transcriptList, latestCompletedRecording),
    audioRanges: await loadAudioRanges({
      supabase,
      walkthroughId,
      playbackRecordingId: latestCompletedRecording?.id ?? activeRecording?.id ?? null,
    }),
  };
}

// Several devices on one walk (flag multi-device-recording): which
// device made each recording, its pauses and loudness trace. A separate read
// so the page still loads before the database has these columns.
async function withDeviceFields(
  supabase: Parameters<typeof loadRecordingDeviceFields>[0],
  walkthroughId: string,
  recordings: AudioRecordingRecord[],
): Promise<AudioRecordingRecord[]> {
  if (!isWebFeatureOn("multi-device-recording") || recordings.length === 0) {
    return recordings;
  }
  const fields = await loadRecordingDeviceFields(supabase, walkthroughId);
  if (fields.size === 0) return recordings;
  return recordings.map((recording) => {
    const extra = fields.get(recording.id);
    return extra ? { ...recording, ...extra } : recording;
  });
}

async function claimWalkthroughInvites(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<void> {
  try {
    const { error } = await supabase.rpc("claim_my_walkthrough_shares");
    if (error) console.warn("[walkthrough-details] invite claim failed", error.message);
  } catch (error) {
    console.warn("[walkthrough-details] invite claim failed", error);
  }
}
