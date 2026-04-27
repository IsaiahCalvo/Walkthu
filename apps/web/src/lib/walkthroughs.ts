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
  mediaAssets: MediaRecord[];
  notes: NoteRecord[];
  audioRecordings: AudioRecordingRecord[];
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
  title: string;
  x: number;
  y: number;
  updated_at: string;
};

export type MediaRecord = {
  id: string;
  kind: string;
  node_id: string | null;
  captured_at_ms: number;
  storage_path: string;
};

export type NoteRecord = {
  id: string;
  node_id: string | null;
  input_kind: string;
  text: string | null;
};

export type AudioRecordingRecord = {
  id: string;
  duration_ms: number | null;
  storage_path: string;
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
      .select("id,floor_id,title,x,y,updated_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("media_assets")
      .select("id,kind,node_id,captured_at_ms,storage_path")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("captured_at_ms", { ascending: false }),
    supabase
      .from("notes")
      .select("id,node_id,input_kind,text")
      .eq("walkthrough_id", walkthroughId)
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

  if (process.env.NODE_ENV !== "production") {
    console.log("[getWalkthroughDetails] result", {
      walkthroughId,
      floorsCount: ((floors as FloorRecord[] | null) ?? []).length,
      floorAssetsTotal: ((floors as FloorRecord[] | null) ?? []).reduce(
        (n, f) => n + (f.floor_assets?.length ?? 0),
        0,
      ),
      nodesCount: ((nodes as NodeRecord[] | null) ?? []).length,
      // Plan 02-09 FIX 1 — same non-enumerable trap as the per-table sites
      // above: route every entry through pgrErrorFields so the JSON.stringify
      // path captures real fields rather than `{}`.
      errors: {
        floorsErr: pgrErrorFields(floorsErr),
        sharesErr: pgrErrorFields(sharesErr),
        nodesErr: pgrErrorFields(nodesErr),
        mediaErr: pgrErrorFields(mediaErr),
        notesErr: pgrErrorFields(notesErr),
        audioErr: pgrErrorFields(audioErr),
      },
    });
  }

  return {
    ...walkthrough,
    floors: floorsWithUrls,
    shares: (shares as ShareRecord[] | null) ?? [],
    nodes: (nodes as NodeRecord[] | null) ?? [],
    mediaAssets: (mediaAssets as MediaRecord[] | null) ?? [],
    notes: (notes as NoteRecord[] | null) ?? [],
    audioRecordings: (audioRecordings as AudioRecordingRecord[] | null) ?? [],
  };
}

async function signedAssetUrl(asset: FloorAssetRecord) {
  const supabase = await createClient();
  const { data } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUrl(asset.storage_path, 60 * 60 * 24);

  return data?.signedUrl ?? null;
}
