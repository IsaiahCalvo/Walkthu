import { createClient } from "@/utils/supabase/server";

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

export type WalkthroughSummary = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  owner_id: string;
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
  // Phase 3 additions — per-node and per-walkthrough derived views.
  nodeMedia: Record<string, MediaRecord[]>;      // nodeId → photo+video assets (oldest first)
  nodeAudio: Record<string, MediaRecord[]>;      // nodeId → audio assets (oldest first)
  nodeNotes: Record<string, NoteRecord>;         // nodeId → single TipTap-JSON notes row per pin
  walkthroughNotes: NoteRecord | null;           // walkthrough-wide notes (nodeId=null, floorId=null)
  // Phase 5 Plan 01 (AUD-01/02) — server-rendered initial state for the
  // Start/Stop Walkthrough toggle. `null` means no active recording; the
  // top bar renders "Start Walkthrough". Otherwise it renders "Stop
  // Walkthrough" with the recording id pre-bound.
  activeRecording: AudioRecordingRecord | null;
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
  // TODO Plan 04: switch to xPct/yPct for all rendering; legacy x/y fetched for transition only
};

export type NodeTypeRecord = {
  id: string;
  template_id: string | null;
  walkthrough_id: string | null;
  name: string;
  color: string | null;
  fill_color: string | null;
  icon_storage_path: string | null;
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
};

// Phase 5 Plan 01 (AUD-01/02) — `storage_path` is nullable: a lifecycle row
// created at "Start walkthrough" exists before any bytes are uploaded.
export type AudioRecordingRecord = {
  id: string;
  duration_ms: number | null;
  storage_path: string | null;
  started_at: string;
  ended_at: string | null;
};

export async function getWalkthroughs(): Promise<WalkthroughSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("walkthroughs")
    .select("id,name,address,status,updated_at,owner_id")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Failed to load walkthroughs", error);
    return [];
  }

  return data ?? [];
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
      .select("id,template_id,walkthrough_id,name,color,fill_color,icon_storage_path")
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
      .select("id,floor_id,node_type_id,title,page_index,x_pct,y_pct,x,y,updated_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("node_types")
      .select("id,template_id,walkthrough_id,name,color,fill_color,icon_storage_path")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("templates")
      .select("id,name,description")
      .is("deleted_at", null)
      .order("created_at", { ascending: true }),
    supabase
      .from("media_assets")
      .select("id,kind,node_id,captured_at_ms,storage_path")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("captured_at_ms", { ascending: true }),
    supabase
      .from("notes")
      // Plan 03-03: extended select to include floor_id, walkthrough_id, updated_at for
      // partitioning into nodeNotes (node_id set) vs walkthroughNotes (node_id=null, floor_id=null).
      // Belt-and-suspenders: re-filter by owner_id (walkthrough.owner_id already confirmed above).
      .select("id,node_id,floor_id,walkthrough_id,input_kind,text,updated_at")
      .eq("walkthrough_id", walkthroughId)
      .eq("owner_id", walkthrough.owner_id)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("audio_recordings")
      .select("id,duration_ms,storage_path,started_at,ended_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("started_at", { ascending: false }),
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

  // Plan 03-03: map raw node rows to NodeRecord (canonical xPct/yPct/pageIndex).
  type RawNode = { id: string; floor_id: string; node_type_id: string | null; title: string; page_index: number | null; x_pct: number | null; y_pct: number | null; x: number | null; y: number | null; updated_at: string };
  const mappedNodes: NodeRecord[] = ((nodes as RawNode[] | null) ?? []).map((row) => ({
    id: row.id,
    floor_id: row.floor_id,
    nodeTypeId: row.node_type_id ?? null,
    title: row.title,
    pageIndex: row.page_index ?? 0,
    xPct: Number(row.x_pct ?? 0),
    yPct: Number(row.y_pct ?? 0),
    updated_at: row.updated_at,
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
  type RawMedia = { id: string; kind: string; node_id: string | null; captured_at_ms: number; storage_path: string };
  const allMedia: MediaRecord[] = await Promise.all(
    ((mediaAssets as RawMedia[] | null) ?? []).map(async (m) => ({
      id: m.id,
      kind: m.kind as MediaRecord["kind"],
      node_id: m.node_id,
      captured_at_ms: m.captured_at_ms,
      storage_path: m.storage_path,
      signedUrl: await signedMediaUrl(m.storage_path),
    })),
  );

  // Partition media into nodeMedia (photo+video) and nodeAudio (audio), keyed by nodeId.
  const nodeMedia: Record<string, MediaRecord[]> = {};
  const nodeAudio: Record<string, MediaRecord[]> = {};
  for (const m of allMedia) {
    if (!m.node_id) continue;
    if (m.kind === "audio") {
      (nodeAudio[m.node_id] ??= []).push(m);
    } else {
      (nodeMedia[m.node_id] ??= []).push(m);
    }
  }

  // Plan 03-03: partition notes into per-pin map and walkthrough-level single row.
  type RawNote = { id: string; node_id: string | null; floor_id: string | null; walkthrough_id: string; input_kind: string; text: string | null; updated_at: string };
  const allNotes: NoteRecord[] = ((notes as RawNote[] | null) ?? []).map((n) => ({
    id: n.id,
    node_id: n.node_id,
    floor_id: n.floor_id,
    walkthrough_id: n.walkthrough_id,
    input_kind: n.input_kind,
    text: n.text,
    updated_at: n.updated_at,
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
      },
    });
  }

  // Phase 5 Plan 01 (AUD-01/02) — pick the most recent NON-deleted recording
  // with `ended_at IS NULL`. The Phase 1 schema's
  // `audio_recordings_one_master_per_walkthrough_idx` makes this list at most
  // one row per walkthrough, but we still pick `[0]` defensively in case
  // older fixture data violates the unique partial index.
  const recordingsList = (audioRecordings as AudioRecordingRecord[] | null) ?? [];
  const activeRecording =
    recordingsList.find((r) => r.ended_at === null) ?? null;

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
    // Phase 3 derived views
    nodeMedia,
    nodeAudio,
    nodeNotes,
    walkthroughNotes,
    // Phase 5 Plan 01 — initial state for the Start/Stop Walkthrough toggle.
    activeRecording,
  };
}

async function signedAssetUrl(asset: FloorAssetRecord) {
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
