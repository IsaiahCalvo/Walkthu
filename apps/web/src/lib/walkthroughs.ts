import { createClient } from "@/utils/supabase/server";
import type { MeetingDocumentJson, MeetingNoteSection } from "@walkthrough/shared";

// Plan 02-09 FIX 1 — Supabase / PostgREST error objects have non-enumerable
// own properties. `JSON.stringify(err)` (used by DevLogger.safeStringify and
// by the Next.js dev-overlay capture path) therefore returns `{}` — that's
// what produced the empty `[getWalkthroughDetails:floors] {}` log entry the
// user saw in the post-02-08 smoke test. Pull the fields explicitly into a
// plain object before logging.
function pgrErrorFields(err: unknown): Record<string, unknown> | null {
  if (!err) return null;
  if (typeof err !== "object") return { value: String(err) };
  const e = err as Record<string, unknown>;
  return {
    message: e.message ?? null,
    code: e.code ?? null,
    details: e.details ?? null,
    hint: e.hint ?? null,
    name: e.name ?? null,
  };
}

function cleanMeetingSections(raw: unknown): MeetingNoteSection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((section) => {
      if (!section || typeof section !== "object") return null;
      const record = section as Record<string, unknown>;
      const title = typeof record.title === "string" ? record.title.trim() : "";
      if (!title) return null;
      const body = typeof record.body === "string" ? record.body.trim() : "";
      return {
        title,
        kind: typeof record.kind === "string" && record.kind.trim() ? record.kind.trim() : "adaptive",
        ...(body ? { body } : {}),
        items: Array.isArray(record.items)
          ? record.items.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          : [],
      };
    })
    .filter((section): section is MeetingNoteSection => section !== null);
}

function cleanMeetingDocumentJson(raw: unknown): MeetingDocumentJson {
  if (!raw || typeof raw !== "object") return { type: "doc", content: [] };
  const record = raw as Record<string, unknown>;
  if (record.type !== "doc" || !Array.isArray(record.content)) {
    return { type: "doc", content: [] };
  }
  return {
    type: "doc",
    content: record.content.filter(
      (item): item is Record<string, unknown> => !!item && typeof item === "object",
    ),
  };
}

export type WalkthroughSummary = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  owner_id: string;
  thumbnail?: {
    format: string;
    signedUrl: string | null;
    originalFilename: string | null;
    width: number | null;
    height: number | null;
  };
  // Aggregate stats for the home Index card. Optional so existing call sites
  // (e.g. WalkthroughDetails extension) continue to compile.
  stats?: {
    floors: number;
    nodes: number;
    notes: number;
    photos: number;
    audioMs: number;
    fileFormat: string | null;
  };
};

export type WalkthroughDetails = WalkthroughSummary & {
  floors: FloorRecord[];
  shares: ShareRecord[];
  nodes: NodeRecord[];
  nodeTypes: NodeTypeRecord[];
  templates: TemplateRecord[];
  mediaAssets: MediaRecord[];
  notes: NoteRecord[];
  audioRecordings: AudioRecordingRecord[];
  transcripts: TranscriptRecord[];
  transcriptCues: TranscriptCueRecord[];
  transcriptInsights: TranscriptInsightRecord[];
  actionItems: ActionItemRecord[];
  // Phase 3 additions — per-node and per-walkthrough derived views.
  nodeMedia: Record<string, MediaRecord[]>;      // nodeId → photo+video assets (oldest first)
  nodeAudio: Record<string, MediaRecord[]>;      // nodeId → audio assets (oldest first)
  globalMedia: MediaRecord[];
  nodeNotes: Record<string, NoteRecord>;         // nodeId → single TipTap-JSON notes row per pin
  walkthroughNotes: NoteRecord | null;           // walkthrough-wide notes (nodeId=null, floorId=null)
  // Phase 5 Plan 01 (AUD-01/02) — server-rendered initial state for the
  // Start/Stop Walkthrough toggle. `null` means no active recording; the
  // top bar renders "Start Walkthrough". Otherwise it renders "Stop
  // Walkthrough" with the recording id pre-bound.
  activeRecording: AudioRecordingRecord | null;
  latestCompletedRecording: AudioRecordingRecord | null;
  hasCleanedTranscript: boolean;
  // Phase 5 Plan 02 (AUD-04 + playback) — `audio_ranges` rows for the latest
  // completed recording (or active recording if no completed one). Drives the
  // PlaybackTimeline highlight integration and the per-node range chips in
  // popup/sidebar Audio tabs. Empty list when no recording exists.
  audioRanges: AudioRangeRecord[];
  // VIEW-08 — floor-plan canvas annotations (pen + highlighter strokes),
  // grouped by `${floorId}:${pageIndex}` so StrokeLayer can splat them per-page.
  annotationsByPage: Record<string, AnnotationRecord[]>;
};

// VIEW-08 — pen / highlighter stroke captured on the floor-plan canvas.
// `stroke` is JSONB: { points: [{xPct, yPct}, ...], color, opacity, widthPx }.
export type AnnotationStrokeShape = {
  points: Array<{ xPct: number; yPct: number }>;
  color: string;
  opacity: number;
  widthPx: number;
};
export type AnnotationRecord = {
  id: string;
  walkthrough_id: string;
  floor_id: string | null;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: AnnotationStrokeShape;
  updated_at: string;
};

export type FloorRecord = {
  id: string;
  name: string;
  level_index: number;
  active_asset_id: string | null;
  floor_assets: FloorAssetRecord[];
};

export type FloorAssetRecord = {
  id: string;
  kind: string;
  format: string;
  storage_path: string;
  original_filename: string;
  width: number | null;
  height: number | null;
  signedUrl?: string | null;
};

export type ShareRecord = {
  id: string;
  invitee_email: string;
  role: string;
  revoked_at: string | null;
};

export type NodeRecord = {
  id: string;
  floor_id: string;
  nodeTypeId?: string | null;
  title: string;
  pageIndex: number;   // Plan 01 column (page_index)
  xPct: number;        // Plan 01 column (x_pct)
  yPct: number;        // Plan 01 column (y_pct)
  updated_at: string;
  created_during_recording_id?: string | null;
  createdDuringRecordingStartedAt?: string | null;
  // TODO Plan 04: switch to xPct/yPct for all rendering; legacy x/y fetched for transition only
};

export type NodeTypeRecord = {
  id: string;
  template_id: string | null;
  walkthrough_id: string | null;
  name: string;
  color: string | null;
  fill_color: string | null;
  text_color: string | null;
  glyph: string | null;
  icon_storage_path: string | null;
  icon_mode: "inset" | "fullbleed" | null;
  icon_offset_x: number | null;
  icon_offset_y: number | null;
  icon_scale: number | null;
  iconSignedUrl?: string | null;
};

export type TemplateRecord = {
  id: string;
  name: string;
  description: string | null;
  nodeTypes: NodeTypeRecord[];
};

export type MediaRecord = {
  id: string;
  kind: "photo" | "video" | "audio";  // Plan 01 extended MediaKind
  node_id: string | null;
  captured_at_ms: number;
  storage_path: string;
  created_during_recording_id?: string | null;
  createdDuringRecordingStartedAt?: string | null;
  signedUrl?: string | null;
};

export type NoteRecord = {
  id: string;
  node_id: string | null;
  floor_id: string | null;
  walkthrough_id: string;
  input_kind: string;
  text: string | null;
  updated_at: string;
  created_during_recording_id?: string | null;
  createdDuringRecordingStartedAt?: string | null;
};

// Phase 5 Plan 01 (AUD-01/02) — `storage_path` is nullable: a lifecycle row
// created at "Start walkthrough" exists before any bytes are uploaded.
export type AudioRecordingRecord = {
  id: string;
  duration_ms: number | null;
  storage_path: string | null;
  started_at: string;
  ended_at: string | null;
  paused_at: string | null;
  paused_duration_ms: number;
};

// Phase 5 Plan 02 — per-node range stamp inside a master recording (AUD-04).
// `end_ms` is nullable for the "open range" state (range started but not
// ended yet). `node_id` is nullable in the schema but for playback purposes
// we only fetch / use rows with a non-null node_id (a range linked to a pin).
export type AudioRangeRecord = {
  id: string;
  recording_id: string;
  node_id: string;
  start_ms: number;
  end_ms: number | null;
  duration_ms: number | null;
};

export type TranscriptRecord = {
  id: string;
  recording_id: string | null;
  kind: "raw" | "cleaned";
  storage_path: string;
  text?: string | null;
  created_at: string;
};

export type TranscriptInsightRecord = {
  id: string;
  recording_id: string | null;
  transcript_id: string | null;
  provider: "offline" | "cloud" | "fallback";
  model: string | null;
  summary: string;
  talking_points: string[];
  sections: MeetingNoteSection[];
  next_steps: string[];
  document_json: MeetingDocumentJson;
  created_at: string;
};

export type TranscriptCueRecord = {
  id: string;
  recording_id: string | null;
  transcript_id: string;
  cue_index: number;
  start_ms: number;
  end_ms: number;
  text: string;
};

export type ActionItemRecord = {
  id: string;
  transcript_id: string | null;
  title: string;
  status: "open" | "done";
  created_at: string;
};

export async function getWalkthroughs(): Promise<WalkthroughSummary[]> {
  const supabase = await createClient();
  const { data: walkthroughs, error } = await supabase
    .from("walkthroughs")
    .select("id,name,address,status,updated_at,owner_id")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Failed to load walkthroughs", error);
    return [];
  }

  const rows = (walkthroughs as Omit<WalkthroughSummary, "stats" | "thumbnail">[] | null) ?? [];
  if (rows.length === 0) return [];
  const ids = rows.map((w) => w.id);

  // Aggregate stats for the home Index cards. Four lightweight reads in
  // parallel, then bucketed into Maps so the merge step is O(rows). All
  // queries respect RLS — owner_id check + deleted_at filter — so the
  // numbers match what `getWalkthroughDetails` returns for each id.
  const [floorsRes, nodesRes, notesRes, photosRes, audioRes] = await Promise.all([
    supabase
      .from("floors")
      .select(
        "id,walkthrough_id,active_asset_id,floor_assets!floor_assets_floor_id_fkey(id,kind,format,storage_path,original_filename,width,height)",
      )
      .in("walkthrough_id", ids)
      .is("deleted_at", null)
      .order("level_index", { ascending: true }),
    supabase
      .from("nodes")
      .select("id,walkthrough_id")
      .in("walkthrough_id", ids)
      .is("deleted_at", null),
    supabase
      .from("notes")
      .select("id,walkthrough_id")
      .in("walkthrough_id", ids)
      .is("deleted_at", null),
    supabase
      .from("media_assets")
      .select("id,walkthrough_id,kind")
      .in("walkthrough_id", ids)
      .eq("kind", "photo")
      .is("deleted_at", null),
    supabase
      .from("audio_recordings")
      .select("walkthrough_id,duration_ms")
      .in("walkthrough_id", ids)
      .is("deleted_at", null)
      .not("ended_at", "is", null),
  ]);

  if (floorsRes.error) {
    console.error("[getWalkthroughs:floors]", pgrErrorFields(floorsRes.error));
  }
  if (nodesRes.error) {
    console.error("[getWalkthroughs:nodes]", pgrErrorFields(nodesRes.error));
  }
  if (notesRes.error) {
    console.error("[getWalkthroughs:notes]", pgrErrorFields(notesRes.error));
  }
  if (photosRes.error) {
    console.error("[getWalkthroughs:photos]", pgrErrorFields(photosRes.error));
  }
  if (audioRes.error) {
    console.error("[getWalkthroughs:audio]", pgrErrorFields(audioRes.error));
  }

  const floorCounts = new Map<string, number>();
  const fileFormats = new Map<string, string>();
  const thumbnailAssets = new Map<string, FloorAssetRecord>();
  type FloorAggregateRow = {
    id: string;
    walkthrough_id: string;
    active_asset_id: string | null;
    floor_assets: FloorAssetRecord[] | null;
  };
  for (const f of (floorsRes.data ?? []) as FloorAggregateRow[]) {
    floorCounts.set(f.walkthrough_id, (floorCounts.get(f.walkthrough_id) ?? 0) + 1);
    const fmt = f.floor_assets?.[0]?.format ?? null;
    if (fmt && !fileFormats.has(f.walkthrough_id)) {
      fileFormats.set(f.walkthrough_id, fmt);
    }
    if (!thumbnailAssets.has(f.walkthrough_id)) {
      const asset =
        f.floor_assets?.find((candidate) => candidate.id === f.active_asset_id) ??
        f.floor_assets?.[0] ??
        null;
      if (asset) {
        thumbnailAssets.set(f.walkthrough_id, asset);
      }
    }
  }

  const nodeCounts = new Map<string, number>();
  for (const n of (nodesRes.data ?? []) as Array<{ walkthrough_id: string }>) {
    nodeCounts.set(n.walkthrough_id, (nodeCounts.get(n.walkthrough_id) ?? 0) + 1);
  }
  const noteCounts = new Map<string, number>();
  for (const n of (notesRes.data ?? []) as Array<{ walkthrough_id: string }>) {
    noteCounts.set(n.walkthrough_id, (noteCounts.get(n.walkthrough_id) ?? 0) + 1);
  }
  const photoCounts = new Map<string, number>();
  for (const m of (photosRes.data ?? []) as Array<{ walkthrough_id: string }>) {
    photoCounts.set(m.walkthrough_id, (photoCounts.get(m.walkthrough_id) ?? 0) + 1);
  }
  const audioTotals = new Map<string, number>();
  for (const a of (audioRes.data ?? []) as Array<{
    walkthrough_id: string;
    duration_ms: number | null;
  }>) {
    audioTotals.set(
      a.walkthrough_id,
      (audioTotals.get(a.walkthrough_id) ?? 0) + (a.duration_ms ?? 0),
    );
  }

  return Promise.all(
    rows.map(async (w) => {
      const thumbnailAsset = thumbnailAssets.get(w.id) ?? null;
      return {
        ...w,
        thumbnail: thumbnailAsset
          ? {
              format: thumbnailAsset.format,
              signedUrl: await signedAssetUrl(thumbnailAsset),
              originalFilename: thumbnailAsset.original_filename,
              width: thumbnailAsset.width,
              height: thumbnailAsset.height,
            }
          : undefined,
        stats: {
          floors: floorCounts.get(w.id) ?? 0,
          nodes: nodeCounts.get(w.id) ?? 0,
          notes: noteCounts.get(w.id) ?? 0,
          photos: photoCounts.get(w.id) ?? 0,
          audioMs: audioTotals.get(w.id) ?? 0,
          fileFormat: fileFormats.get(w.id) ?? null,
        },
      };
    }),
  );
}

export async function getTemplates(): Promise<TemplateRecord[]> {
  const supabase = await createClient();
  const [
    { data: templates, error: templatesErr },
    { data: nodeTypes, error: nodeTypesErr },
  ] = await Promise.all([
    supabase
      .from("templates")
      .select("id,name,description")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("node_types")
      .select("id,template_id,walkthrough_id,name,color,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale")
      .is("deleted_at", null)
      .is("walkthrough_id", null)
      .order("created_at", { ascending: true }),
  ]);

  if (templatesErr) console.error("[getTemplates:templates]", pgrErrorFields(templatesErr));
  if (nodeTypesErr) console.error("[getTemplates:nodeTypes]", pgrErrorFields(nodeTypesErr));

  const nodeTypeRows = (nodeTypes as NodeTypeRecord[] | null) ?? [];
  await attachNodeTypeIconUrls(nodeTypeRows);

  const typesByTemplate = new Map<string, NodeTypeRecord[]>();
  for (const nodeType of nodeTypeRows) {
    if (!nodeType.template_id) continue;
    const existing = typesByTemplate.get(nodeType.template_id) ?? [];
    existing.push(nodeType);
    typesByTemplate.set(nodeType.template_id, existing);
  }

  return ((templates as Omit<TemplateRecord, "nodeTypes">[] | null) ?? []).map((template) => ({
    ...template,
    nodeTypes: typesByTemplate.get(template.id) ?? [],
  }));
}

export async function getWalkthroughDetails(
  walkthroughId: string,
): Promise<WalkthroughDetails | null> {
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
  const [
    { data: floors, error: floorsErr },
    { data: shares, error: sharesErr },
    { data: nodes, error: nodesErr },
    { data: nodeTypes, error: nodeTypesErr },
    { data: templates, error: templatesErr },
    { data: mediaAssets, error: mediaErr },
    { data: notes, error: notesErr },
    { data: audioRecordings, error: audioErr },
    { data: transcripts, error: transcriptsErr },
    { data: transcriptInsights, error: transcriptInsightsErr },
    { data: actionItems, error: actionItemsErr },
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
    supabase
      .from("walkthrough_shares")
      .select("id,invitee_email,role,revoked_at")
      .eq("walkthrough_id", walkthroughId)
      .order("created_at"),
    supabase
      .from("nodes")
      // Plan 03-03: added page_index, x_pct, y_pct (Plan 01 columns). Legacy x/y kept for
      // transition — TODO Plan 04: switch all rendering to xPct/yPct and drop x/y from select.
      .select("id,floor_id,node_type_id,title,page_index,x_pct,y_pct,x,y,updated_at,created_during_recording_id")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("node_types")
      .select("id,template_id,walkthrough_id,name,color,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("templates")
      .select("id,name,description")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("media_assets")
      .select("id,kind,node_id,captured_at_ms,storage_path,created_during_recording_id")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("captured_at_ms", { ascending: true }),
    supabase
      .from("notes")
      // Plan 03-03: extended select to include floor_id, walkthrough_id, updated_at for
      // partitioning into nodeNotes (node_id set) vs walkthroughNotes (node_id=null, floor_id=null).
      // Belt-and-suspenders: re-filter by owner_id (walkthrough.owner_id already confirmed above).
      .select("id,node_id,floor_id,walkthrough_id,input_kind,text,updated_at,created_during_recording_id")
      .eq("walkthrough_id", walkthroughId)
      .eq("owner_id", walkthrough.owner_id)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("audio_recordings")
      .select("id,duration_ms,storage_path,started_at,ended_at,paused_at,paused_duration_ms")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("started_at", { ascending: false }),
    supabase
      .from("transcripts")
      .select("id,recording_id,kind,storage_path,created_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("transcript_insights")
      .select("id,recording_id,transcript_id,provider,model,summary,talking_points,sections,next_steps,document_json,created_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("action_items")
      .select("id,transcript_id,title,status,created_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
  ]);

  // Plan 02-09 FIX 1 — pipe each error through pgrErrorFields so the captured
  // log shows the message/code/details/hint instead of an empty `{}` (Supabase
  // / PostgREST errors have non-enumerable own properties; JSON.stringify drops
  // them silently).
  if (floorsErr) {
    console.error("[getWalkthroughDetails:floors]", {
      walkthroughId,
      ...pgrErrorFields(floorsErr),
    });
  }
  if (sharesErr) {
    console.error("[getWalkthroughDetails:shares]", {
      walkthroughId,
      ...pgrErrorFields(sharesErr),
    });
  }
  if (nodesErr) {
    console.error("[getWalkthroughDetails:nodes]", {
      walkthroughId,
      ...pgrErrorFields(nodesErr),
    });
  }
  if (nodeTypesErr) {
    console.error("[getWalkthroughDetails:nodeTypes]", {
      walkthroughId,
      ...pgrErrorFields(nodeTypesErr),
    });
  }
  if (templatesErr) {
    console.error("[getWalkthroughDetails:templates]", {
      walkthroughId,
      ...pgrErrorFields(templatesErr),
    });
  }
  if (mediaErr) {
    console.error("[getWalkthroughDetails:mediaAssets]", {
      walkthroughId,
      ...pgrErrorFields(mediaErr),
    });
  }
  if (notesErr) {
    console.error("[getWalkthroughDetails:notes]", {
      walkthroughId,
      ...pgrErrorFields(notesErr),
    });
  }
  if (audioErr) {
    console.error("[getWalkthroughDetails:audioRecordings]", {
      walkthroughId,
      ...pgrErrorFields(audioErr),
    });
  }
  if (transcriptsErr) {
    console.error("[getWalkthroughDetails:transcripts]", {
      walkthroughId,
      ...pgrErrorFields(transcriptsErr),
    });
  }
  if (transcriptInsightsErr) {
    console.error("[getWalkthroughDetails:transcriptInsights]", {
      walkthroughId,
      ...pgrErrorFields(transcriptInsightsErr),
    });
  }
  if (actionItemsErr) {
    console.error("[getWalkthroughDetails:actionItems]", {
      walkthroughId,
      ...pgrErrorFields(actionItemsErr),
    });
  }

  const floorsWithUrls = await Promise.all(
    ((floors as FloorRecord[] | null) ?? []).map(async (floor) => ({
      ...floor,
      floor_assets: await Promise.all(
        (floor.floor_assets ?? []).map(async (asset) => ({
          ...asset,
          signedUrl: await signedAssetUrl(asset),
        })),
      ),
    })),
  );

  const recordingStartedAtById = new Map(
    ((audioRecordings as AudioRecordingRecord[] | null) ?? []).map((recording) => [
      recording.id,
      recording.started_at,
    ]),
  );

  // Plan 03-03: map raw node rows to NodeRecord (canonical xPct/yPct/pageIndex).
  type RawNode = { id: string; floor_id: string; node_type_id: string | null; title: string; page_index: number | null; x_pct: number | null; y_pct: number | null; x: number | null; y: number | null; updated_at: string; created_during_recording_id: string | null };
  const mappedNodes: NodeRecord[] = ((nodes as RawNode[] | null) ?? []).map((row) => ({
    id: row.id,
    floor_id: row.floor_id,
    nodeTypeId: row.node_type_id ?? null,
    title: row.title,
    pageIndex: row.page_index ?? 0,
    xPct: Number(row.x_pct ?? 0),
    yPct: Number(row.y_pct ?? 0),
    updated_at: row.updated_at,
    created_during_recording_id: row.created_during_recording_id,
    createdDuringRecordingStartedAt: row.created_during_recording_id
      ? recordingStartedAtById.get(row.created_during_recording_id) ?? null
      : null,
  }));

  const nodeTypeRows = ((nodeTypes as NodeTypeRecord[] | null) ?? []).filter(
    (type) => type.walkthrough_id === walkthroughId || type.walkthrough_id === null,
  );
  await attachNodeTypeIconUrls(nodeTypeRows);
  const templateRows = ((templates as Omit<TemplateRecord, "nodeTypes">[] | null) ?? []).map((template) => ({
    ...template,
    nodeTypes: nodeTypeRows.filter((type) => type.template_id === template.id),
  }));

  // Plan 03-03: resolve signed read URLs for all per-node media + audio assets.
  type RawMedia = { id: string; kind: string; node_id: string | null; captured_at_ms: number; storage_path: string; created_during_recording_id: string | null };
  const allMedia: MediaRecord[] = await Promise.all(
    ((mediaAssets as RawMedia[] | null) ?? []).map(async (m) => ({
      id: m.id,
      kind: m.kind as MediaRecord["kind"],
      node_id: m.node_id,
      captured_at_ms: m.captured_at_ms,
      storage_path: m.storage_path,
      created_during_recording_id: m.created_during_recording_id,
      createdDuringRecordingStartedAt: m.created_during_recording_id
        ? recordingStartedAtById.get(m.created_during_recording_id) ?? null
        : null,
      signedUrl: await signedMediaUrl(m.storage_path),
    })),
  );

  // Partition media into nodeMedia (photo+video) and nodeAudio (audio), keyed by nodeId.
  const nodeMedia: Record<string, MediaRecord[]> = {};
  const nodeAudio: Record<string, MediaRecord[]> = {};
  const globalMedia: MediaRecord[] = [];
  for (const m of allMedia) {
    if (!m.node_id) {
      if (m.kind !== "audio") globalMedia.push(m);
      continue;
    }
    if (m.kind === "audio") {
      (nodeAudio[m.node_id] ??= []).push(m);
    } else {
      (nodeMedia[m.node_id] ??= []).push(m);
    }
  }

  // Plan 03-03: partition notes into per-pin map and walkthrough-level single row.
  type RawNote = { id: string; node_id: string | null; floor_id: string | null; walkthrough_id: string; input_kind: string; text: string | null; updated_at: string; created_during_recording_id: string | null };
  const allNotes: NoteRecord[] = ((notes as RawNote[] | null) ?? []).map((n) => ({
    id: n.id,
    node_id: n.node_id,
    floor_id: n.floor_id,
    walkthrough_id: n.walkthrough_id,
    input_kind: n.input_kind,
    text: n.text,
    updated_at: n.updated_at,
    created_during_recording_id: n.created_during_recording_id,
    createdDuringRecordingStartedAt: n.created_during_recording_id
      ? recordingStartedAtById.get(n.created_during_recording_id) ?? null
      : null,
  }));

  const nodeNotes: Record<string, NoteRecord> = {};
  let walkthroughNotes: NoteRecord | null = null;
  for (const note of allNotes) {
    if (note.node_id) {
      // Per-pin: keep the most recently updated row if duplicates exist (D-32).
      const existing = nodeNotes[note.node_id];
      if (!existing || note.updated_at > existing.updated_at) {
        nodeNotes[note.node_id] = note;
      }
    } else if (!note.floor_id) {
      // Walkthrough-level: node_id IS NULL AND floor_id IS NULL (D-33).
      if (!walkthroughNotes || note.updated_at > walkthroughNotes.updated_at) {
        walkthroughNotes = note;
      }
    }
  }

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
        floorsErr: pgrErrorFields(floorsErr),
        sharesErr: pgrErrorFields(sharesErr),
        nodesErr: pgrErrorFields(nodesErr),
        nodeTypesErr: pgrErrorFields(nodeTypesErr),
        templatesErr: pgrErrorFields(templatesErr),
        mediaErr: pgrErrorFields(mediaErr),
        notesErr: pgrErrorFields(notesErr),
        audioErr: pgrErrorFields(audioErr),
        transcriptsErr: pgrErrorFields(transcriptsErr),
        transcriptInsightsErr: pgrErrorFields(transcriptInsightsErr),
        actionItemsErr: pgrErrorFields(actionItemsErr),
      },
    });
  }

  // Phase 5 Plan 01 (AUD-01/02) — pick the most recent NON-deleted recording
  // with `ended_at IS NULL`. The Phase 1 schema's
  // `audio_recordings_one_master_per_walkthrough_idx` makes this list at most
  // one row per walkthrough, but we still pick `[0]` defensively in case
  // older fixture data violates the unique partial index.
  const recordingsList = ((audioRecordings as AudioRecordingRecord[] | null) ?? []).map(
    (recording) => ({
      ...recording,
      paused_at: recording.paused_at ?? null,
      paused_duration_ms:
        recording.paused_duration_ms === null ||
        recording.paused_duration_ms === undefined
          ? 0
          : Number(recording.paused_duration_ms),
    }),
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
  let audioRanges: AudioRangeRecord[] = [];
  if (playbackRecordingId) {
    const { data: rangeRows, error: rangeErr } = await supabase
      .from("audio_ranges")
      .select("id,recording_id,node_id,start_ms,end_ms,duration_ms")
      .eq("recording_id", playbackRecordingId)
      .eq("owner_id", walkthrough.owner_id)
      .is("deleted_at", null)
      .not("node_id", "is", null)
      .order("start_ms", { ascending: true });
    if (rangeErr) {
      console.error("[getWalkthroughDetails:audioRanges]", {
        walkthroughId,
        ...pgrErrorFields(rangeErr),
      });
    }
    type RawRange = {
      id: string;
      recording_id: string;
      node_id: string | null;
      start_ms: number | string;
      end_ms: number | string | null;
      duration_ms: number | string | null;
    };
    audioRanges = ((rangeRows as RawRange[] | null) ?? [])
      .filter((r): r is RawRange & { node_id: string } => r.node_id !== null)
      .map((r) => ({
        id: r.id,
        recording_id: r.recording_id,
        node_id: r.node_id,
        start_ms: Number(r.start_ms),
        end_ms: r.end_ms === null ? null : Number(r.end_ms),
        duration_ms: r.duration_ms === null ? null : Number(r.duration_ms),
      }));
  }
  const transcriptRows = (transcripts as TranscriptRecord[] | null) ?? [];
  const transcriptList = await Promise.all(
    transcriptRows.map(async (transcript) => {
      const { data: blob, error: transcriptDownloadErr } = await supabase.storage
        .from("walkthrough-assets")
        .download(transcript.storage_path);
      if (transcriptDownloadErr || !blob) {
        return { ...transcript, text: null };
      }
      return { ...transcript, text: await blob.text() };
    }),
  );
  let transcriptCueList: TranscriptCueRecord[] = [];
  const transcriptIds = transcriptList.map((transcript) => transcript.id);
  if (transcriptIds.length > 0) {
    const { data: cueRows, error: cuesErr } = await supabase
      .from("transcript_cues")
      .select("id,recording_id,transcript_id,cue_index,start_ms,end_ms,text")
      .in("transcript_id", transcriptIds)
      .eq("owner_id", walkthrough.owner_id)
      .is("deleted_at", null)
      .order("cue_index", { ascending: true });
    if (cuesErr) {
      console.error("[getWalkthroughDetails:transcriptCues]", {
        walkthroughId,
        ...pgrErrorFields(cuesErr),
      });
    }
    transcriptCueList = ((cueRows as TranscriptCueRecord[] | null) ?? []).map((cue) => ({
      ...cue,
      start_ms: Number(cue.start_ms),
      end_ms: Number(cue.end_ms),
      cue_index: Number(cue.cue_index),
    }));
  }
  const actionItemList = (actionItems as ActionItemRecord[] | null) ?? [];
  type RawTranscriptInsight = {
    id: string;
    recording_id: string | null;
    transcript_id: string | null;
    provider: string;
    model: string | null;
    summary: string;
    talking_points: unknown;
    sections: unknown;
    next_steps: unknown;
    document_json: unknown;
    created_at: string;
  };
  const transcriptInsightList: TranscriptInsightRecord[] = (
    (transcriptInsights as RawTranscriptInsight[] | null) ?? []
  ).map((insight) => ({
    id: insight.id,
    recording_id: insight.recording_id,
    transcript_id: insight.transcript_id,
    provider:
      insight.provider === "offline" || insight.provider === "cloud"
        ? insight.provider
        : "fallback",
    model: insight.model,
    summary: insight.summary,
    talking_points: Array.isArray(insight.talking_points)
      ? insight.talking_points.filter((item): item is string => typeof item === "string")
      : [],
    sections: cleanMeetingSections(insight.sections),
    next_steps: Array.isArray(insight.next_steps)
      ? insight.next_steps.filter((item): item is string => typeof item === "string")
      : [],
    document_json: cleanMeetingDocumentJson(insight.document_json),
    created_at: insight.created_at,
  }));
  const hasCleanedTranscript = transcriptList.some(
    (t) =>
      t.kind === "cleaned" &&
      (!latestCompletedRecording ||
        t.recording_id === latestCompletedRecording.id),
  );

  // VIEW-08 — fetch floor-plan canvas annotations (pen + highlighter strokes).
  // Server-side filter by walkthrough_id; RLS enforces owner scope. Group into
  // Record<`${floorId}:${pageIndex}`, AnnotationRecord[]> so StrokeLayer can
  // splat per-page without scanning the whole list per render.
  const annotationsByPage: Record<string, AnnotationRecord[]> = {};
  const { data: annotationRows, error: annotationsErr } = await supabase
    .from("annotations")
    .select("id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at")
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (annotationsErr) {
    console.error("[getWalkthroughDetails:annotations]", {
      walkthroughId,
      ...pgrErrorFields(annotationsErr),
    });
  }
  type RawAnnotation = {
    id: string;
    walkthrough_id: string;
    floor_id: string | null;
    page_index: number;
    kind: string;
    stroke: unknown;
    updated_at: string;
  };
  for (const row of (annotationRows as RawAnnotation[] | null) ?? []) {
    if (row.kind !== "pen" && row.kind !== "highlighter") continue;
    const stroke = row.stroke as AnnotationRecord["stroke"] | null;
    if (!stroke || !Array.isArray(stroke.points)) continue;
    const record: AnnotationRecord = {
      id: row.id,
      walkthrough_id: row.walkthrough_id,
      floor_id: row.floor_id,
      pageIndex: row.page_index,
      kind: row.kind,
      stroke,
      updated_at: row.updated_at,
    };
    // Annotations created before a floor binding (legacy / shared scope) keep
    // floor_id=null; key those off "all:pageIndex" so they don't collide with
    // floor-specific keys. StrokeLayer ignores those for now.
    const key = `${row.floor_id ?? "all"}:${row.page_index}`;
    (annotationsByPage[key] ??= []).push(record);
  }

  return {
    ...walkthrough,
    floors: floorsWithUrls,
    shares: (shares as ShareRecord[] | null) ?? [],
    nodes: mappedNodes,
    nodeTypes: nodeTypeRows,
    templates: templateRows,
    mediaAssets: allMedia,
    notes: allNotes,
    audioRecordings: recordingsList,
    transcripts: transcriptList,
    transcriptCues: transcriptCueList,
    transcriptInsights: transcriptInsightList,
    actionItems: actionItemList,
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
    // VIEW-08 — floor-plan canvas annotations grouped per page.
    annotationsByPage,
  };
}

async function signedAssetUrl(asset: FloorAssetRecord) {
  if (asset.format === "pdf") {
    return `/api/floor-assets/${asset.id}/file`;
  }

  const supabase = await createClient();
  const { data } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(asset.storage_path, 60 * 60 * 24);

  return data?.signedUrl ?? null;
}

// Plan 03-03: signed read URL for per-pin media/audio assets (same 24h TTL as floor assets).
async function signedMediaUrl(storagePath: string) {
  const supabase = await createClient();
  const { data } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(storagePath, 60 * 60 * 24);

  return data?.signedUrl ?? null;
}

async function attachNodeTypeIconUrls(nodeTypes: NodeTypeRecord[]) {
  await Promise.all(
    nodeTypes.map(async (nodeType) => {
      nodeType.iconSignedUrl = nodeType.icon_storage_path
        ? await signedMediaUrl(nodeType.icon_storage_path)
        : null;
    }),
  );
}
