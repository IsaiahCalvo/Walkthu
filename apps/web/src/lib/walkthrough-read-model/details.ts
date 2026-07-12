import { createClient } from "@/utils/supabase/server";
import { loadAudioRanges } from "./details-audio";
import {
  detailsQueryErrorSummary,
  logDetailsQueryErrors,
} from "./details-errors";
import {
  loadTranscriptMetadata,
  TRANSCRIPT_METADATA_SELECT,
  type RawTranscriptRow,
} from "./details-transcripts";
import {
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
import {
  createStorageUrlSigner,
} from "./storage-urls";
import type {
  WalkthroughDetails,
  FloorRecord,
  ShareRecord,
  AudioRecordingRecord,
} from "./types";

export async function getWalkthroughDetails(
  walkthroughId: string,
  options: { detailLevel?: "initial" | "full" } = {},
): Promise<WalkthroughDetails | null> {
  const detailLevel = options.detailLevel ?? "full";
  const includeSecondary = detailLevel === "full";
  const supabase = await createClient();
  const { data: walkthrough, error } = await supabase
    .from("walkthroughs")
    .select("id,name,address,status,updated_at,owner_id")
    .eq("id", walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !walkthrough) {
    console.error("Failed to load walkthrough", error);
    return null;
  }

  // Plan 02-08 FIX 1 — every parallel query captures BOTH data AND error.
  // The previous version destructured only `data`, so RLS denials and embedded-
  // resource resolution failures (e.g. ambiguous `floor_assets(...)` join)
  // disappeared into `null` → coerced to `[]` → silent empty viewer.
  //
  // RLS audit (read-only, documented for the next debug pass):
  //   - Phase 1 schema policy `floors_owner_all`
  //     (supabase/migrations/20260425153252_phase1_capture_schema.sql:443-446)
  //     is `using (owner_id = auth.uid()) with check (owner_id = auth.uid())`.
  //   - Migrations 20260425162708 / 20260425162838 only touch
  //     `walkthroughs_shared_select` and `walkthrough_shares_invitee_select` —
  //     the `floors` owner policy is unchanged. Owner SELECT is permitted.
  //   - The embedded `floor_assets(...)` relationship resolves via the FK
  //     `floor_assets.floor_id REFERENCES public.floors(id)` (named
  //     `floor_assets_floor_id_fkey` per the migration's implicit constraint
  //     name). If a tagged `[getWalkthroughDetails:floors]` console.error
  //     surfaces an "embedded resource"/"ambiguous relationship" message in
  //     a future test, switch to the explicit form:
  //       floor_assets!floor_assets_floor_id_fkey(id,kind,format,...)
  const scopedNodeTypesPromise = loadScopedNodeTypes({ supabase, walkthroughId });

  const [
    { data: floors, error: floorsErr },
    { data: shares, error: sharesErr },
    { data: nodes, error: nodesErr },
    { data: mediaAssets, error: mediaErr },
    { data: notes, error: notesErr },
    { data: audioRecordings, error: audioErr },
    { data: transcripts, error: transcriptsErr },
  ] = await Promise.all([
    supabase
      .from("floors")
      // Plan 02-09 FIX 1 — explicit FK constraint name dodges PostgREST
      // embed-resolution ambiguity. Constraint name auto-derived by Postgres
      // from `references public.floors(id) on delete cascade` per Phase 1
      // schema (supabase/migrations/20260425153252_phase1_capture_schema.sql:89).
      .select("id,name,level_index,active_asset_id,floor_assets!floor_assets_floor_id_fkey(id,kind,format,storage_path,original_filename,width,height)")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("level_index"),
    includeSecondary
      ? supabase
          .from("walkthrough_shares")
          .select("id,invitee_email,role,revoked_at")
          .eq("walkthrough_id", walkthroughId)
          .order("created_at")
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("nodes")
      // Plan 03-03: added page_index, x_pct, y_pct (Plan 01 columns). Legacy x/y kept for
      // transition — TODO Plan 04: switch all rendering to xPct/yPct and drop x/y from select.
      .select("id,floor_id,node_type_id,title,page_index,x_pct,y_pct,x,y,updated_at,created_during_recording_id")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    includeSecondary
      ? supabase
          .from("media_assets")
          .select("id,kind,node_id,captured_at_ms,storage_path,created_during_recording_id")
          .eq("walkthrough_id", walkthroughId)
          .is("deleted_at", null)
          .order("captured_at_ms", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    includeSecondary
      ? supabase
          .from("notes")
          // Plan 03-03: extended select to include floor_id, walkthrough_id, updated_at for
          // partitioning into nodeNotes (node_id set) vs walkthroughNotes (node_id=null, floor_id=null).
          // Access is controlled by RLS so org-visible notes from collaborators are not hidden.
          .select("id,node_id,floor_id,walkthrough_id,input_kind,text,updated_at,created_during_recording_id")
          .eq("walkthrough_id", walkthroughId)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("audio_recordings")
      .select("id,duration_ms,storage_path,started_at,ended_at,paused_at,paused_duration_ms")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("started_at", { ascending: false }),
    includeSecondary
      ? supabase
          .from("transcripts")
          .select(TRANSCRIPT_METADATA_SELECT)
          .eq("walkthrough_id", walkthroughId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const {
    nodeTypes: nodeTypeRows,
    errors: nodeTypeErrors,
  } = await scopedNodeTypesPromise;

  const storageUrlSigner = createStorageUrlSigner(supabase);
  const floorsWithUrlsPromise = Promise.all(
    ((floors as FloorRecord[] | null) ?? []).map(async (floor) => ({
      ...floor,
      floor_assets: await Promise.all(
        (floor.floor_assets ?? []).map(async (asset) => {
          const signed =
            await storageUrlSigner.signedAssetUrlWithExpiry(asset);
          return {
            ...asset,
            signedUrl: signed.signedUrl,
            signedUrlExpiresAt: signed.signedUrlExpiresAt,
          };
        }),
      ),
    })),
  );
  const nodeTypeIconUrlsPromise =
    storageUrlSigner.attachNodeTypeIconUrls(nodeTypeRows);
  const templatesPromise = loadTemplatesForNodeTypes({
    supabase,
    nodeTypes: nodeTypeRows,
  });
  const [floorsWithUrls, , { templates: templateRows, templatesErr }] =
    await Promise.all([
      floorsWithUrlsPromise,
      nodeTypeIconUrlsPromise,
      templatesPromise,
    ]);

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

  // Plan 03-03: map raw node rows to NodeRecord (canonical xPct/yPct/pageIndex).
  const mappedNodes = mapNodes(nodes as RawNode[] | null, recordingStartedAtById);

  // Plan 03-03: resolve signed read URLs for all per-node media + audio assets.
  const allMedia = await mapMedia(
    mediaAssets as RawMedia[] | null,
    recordingStartedAtById,
    storageUrlSigner.signedMediaUrlWithExpiry,
  );

  // Partition media into nodeMedia (photo+video) and nodeAudio (audio), keyed by nodeId.
  const { nodeMedia, nodeAudio, globalMedia } = partitionMedia(allMedia);

  // Plan 03-03: partition notes into per-pin map and walkthrough-level single row.
  const allNotes = mapNotes(notes as RawNote[] | null, recordingStartedAtById);
  const { nodeNotes, walkthroughNotes } = partitionNotes(allNotes);

  if (process.env.NODE_ENV !== "production") {
    console.log("[getWalkthroughDetails] result", {
      walkthroughId,
      floorsCount: ((floors as FloorRecord[] | null) ?? []).length,
      floorAssetsTotal: ((floors as FloorRecord[] | null) ?? []).reduce(
        (n, f) => n + (f.floor_assets?.length ?? 0),
        0,
      ),
      nodesCount: mappedNodes.length,
      nodeMediaCount: Object.values(nodeMedia).reduce((n, arr) => n + arr.length, 0),
      nodeAudioCount: Object.values(nodeAudio).reduce((n, arr) => n + arr.length, 0),
      nodeNotesCount: Object.keys(nodeNotes).length,
      hasWalkthroughNotes: walkthroughNotes !== null,
      // Plan 02-09 FIX 1 — same non-enumerable trap as the per-table sites
      // above: route every entry through pgrErrorFields so the JSON.stringify
      // path captures real fields rather than `{}`.
      errors: {
        ...detailsQueryErrorSummary(queryErrors),
      },
    });
  }

  // Phase 5 Plan 01 (AUD-01/02) — pick the most recent NON-deleted recording
  // with `ended_at IS NULL`. The Phase 1 schema's
  // `audio_recordings_one_master_per_walkthrough_idx` makes this list at most
  // one row per walkthrough, but we still pick `[0]` defensively in case
  // older fixture data violates the unique partial index.
  const recordingsList = mapAudioRecordings(
    (audioRecordings as AudioRecordingRecord[] | null) ?? [],
  );
  const activeRecording =
    recordingsList.find((r) => r.ended_at === null) ?? null;
  const latestCompletedRecording =
    recordingsList.find((r) => r.ended_at !== null) ?? null;

  // Phase 5 Plan 02 (AUD-04 + playback) — fetch all `audio_ranges` rows tied
  // to the playback target recording (latest completed; falls back to the
  // active recording so per-node range marking can land while still rolling).
  // We only care about node-linked ranges for now — media-asset ranges are
  // out of scope for the playback timeline.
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
  const hasCleanedTranscript = transcriptList.some(
    (t) =>
      t.kind === "cleaned" &&
      (!latestCompletedRecording ||
        t.recording_id === latestCompletedRecording.id),
  );

  return {
    ...walkthrough,
    detailLevel,
    floors: floorsWithUrls,
    shares: (shares as ShareRecord[] | null) ?? [],
    nodes: mappedNodes,
    nodeTypes: nodeTypeRows,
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
    // Phase 3 derived views
    nodeMedia,
    nodeAudio,
    globalMedia,
    nodeNotes,
    walkthroughNotes,
    // Phase 5 Plan 01 — initial state for the Start/Stop Walkthrough toggle.
    activeRecording,
    latestCompletedRecording,
    hasCleanedTranscript,
    audioRanges,
    // KAL-158 — annotation stroke JSON is loaded page-by-page by StrokeLayer.
    annotationsByPage: {},
  };
}
