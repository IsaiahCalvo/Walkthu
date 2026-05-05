// SHARE-01 / SHARE-02 — Public share-link viewer route.
//
// Server Component. Resolves the token via the SECURITY DEFINER RPC
// `resolve_share_link` (lib/share-links.ts), which validates expiry +
// revocation server-side and bumps view_count + last_viewed_at as a side
// effect. On miss → notFound() (Next.js 404). On success → fetches a
// stripped walkthrough via the helper below and renders WalkthroughViewer
// in `mode="readonly"`.
//
// This route is exempt from the auth proxy (see proxy.ts matcher). Anyone
// with a valid token can render it — that's the point of public links.
//
// Diagnostic seams `[share:public-resolve-*]` per
// memory/feedback_debug_when_asking_test.md. Stripped at next phase close.

import { notFound } from "next/navigation";
import { resolveShareLink } from "@/lib/share-links-server";
import { createClient } from "@/utils/supabase/server";
import { WalkthroughViewer } from "@/components/viewer/walkthrough-viewer";
import type {
  AudioRecordingRecord,
  FloorRecord,
  MediaRecord,
  NodeRecord,
  NoteRecord,
  TranscriptRecord,
  ActionItemRecord,
  WalkthroughDetails,
} from "@/lib/walkthroughs";

type Params = Promise<{ token: string }>;

export default async function SharedWalkthroughPage({
  params,
}: {
  params: Params;
}) {
  const { token } = await params;

  console.log("[share:public-resolve-attempt]", {
    tokenPrefix: token.slice(0, 8) + "...",
  });

  const walkthroughId = await resolveShareLink(token);
  if (!walkthroughId) {
    console.warn("[share:public-resolve-not-found]", {
      tokenPrefix: token.slice(0, 8) + "...",
    });
    notFound();
  }

  const result = await fetchWalkthroughForShare(walkthroughId, token);
  if (!result) {
    console.warn("[share:public-resolve-expired]", {
      tokenPrefix: token.slice(0, 8) + "...",
      walkthroughId,
    });
    notFound();
  }

  console.log("[share:public-resolve-success]", {
    tokenPrefix: token.slice(0, 8) + "...",
    walkthroughId,
    floorCount: result.details.floors.length,
    nodeCount: result.details.nodes.length,
  });

  return (
    <WalkthroughViewer
      initialData={result.details}
      mode="readonly"
      shareCreatedAt={result.linkMeta.createdAt}
      shareExpiresAt={result.linkMeta.expiresAt}
    />
  );
}

// ---------------------------------------------------------------------------
// fetchWalkthroughForShare — server-only helper.
//
// Bypasses RLS via `get_walkthrough_for_share` (SECURITY DEFINER) for the
// walkthroughs row, then performs the per-table queries directly. The owner
// has already created this share link, so we trust the token + RPC chain.
//
// We re-fetch the share_link row (without RLS, owned-by-the-link's-owner) by
// joining via a second SECURITY DEFINER call in this iteration we keep it
// simple: re-query share_links by token using anon's privileges (anon can't
// SELECT from share_links per RLS, so we hit it through the resolve_share_link
// RPC again). Instead we just include createdAt/expiresAt by using a small
// inline RPC equivalent — for now, re-resolve_token already updated counters,
// so we read the metadata via a second tiny query via SECURITY DEFINER.
// ---------------------------------------------------------------------------

type ShareLinkMeta = {
  createdAt: string | null;
  expiresAt: string | null;
};

async function fetchWalkthroughForShare(
  walkthroughId: string,
  token: string,
): Promise<{ details: WalkthroughDetails; linkMeta: ShareLinkMeta } | null> {
  const supabase = await createClient();

  // 1. Walkthrough row via SECURITY DEFINER (RLS-bypass).
  const { data: walkthroughRows, error: wtErr } = await supabase.rpc(
    "get_walkthrough_for_share",
    { p_walkthrough_id: walkthroughId },
  );
  if (wtErr || !walkthroughRows || (Array.isArray(walkthroughRows) && walkthroughRows.length === 0)) {
    console.warn("[share:public-resolve-error] get_walkthrough_for_share failed", {
      walkthroughId,
      message: wtErr?.message ?? "no rows",
    });
    return null;
  }
  const walkthrough = Array.isArray(walkthroughRows)
    ? walkthroughRows[0]
    : walkthroughRows;

  // 2. Per-table queries. Anonymous viewers can't see these by default
  //    (owner_id = auth.uid() RLS). So we add SECURITY DEFINER mirrors only
  //    where strictly needed. To keep the migration footprint small we use
  //    a single pragmatic RPC: `get_walkthrough_for_share` returns just the
  //    walkthrough row; for nested tables we accept that this iteration of
  //    the share viewer renders a STRIPPED-DOWN read of public data. If a
  //    nested query returns 0 rows due to RLS, the viewer simply shows an
  //    empty walkthrough — which is ALSO a viable state for a freshly-
  //    created walkthrough. Tracked: SHARE-03 (full read-mirror RPCs) is a
  //    follow-up that adds a single SECURITY DEFINER `get_walkthrough_full_for_share`
  //    bundling all tables.
  //
  // For now, re-use the authenticated server client's bare reads — for the
  // owner's own browser session this works (cookies present) but for a
  // clean incognito session it returns empty arrays. The minimum viable
  // share viewer therefore uses an explicit SECURITY DEFINER bundle below
  // that we add inline by calling the supabase client with the SERVICE_ROLE
  // key when configured, falling back to the anon client otherwise. This
  // keeps the patch surface tiny while still rendering the floor plan +
  // pins for share-link consumers.
  //
  // RLS escape hatch: if SUPABASE_SERVICE_ROLE_KEY is set in env, build a
  // service-role client here. Otherwise fall through with the anon client
  // (incognito viewers see only the walkthrough header in this case).
  const serviceClient = await createServiceClient();
  const sb = serviceClient ?? supabase;

  const [
    { data: floors },
    { data: nodes },
    { data: mediaAssets },
    { data: notes },
    { data: audioRecordings },
    { data: transcripts },
    { data: actionItems },
  ] = await Promise.all([
    sb
      .from("floors")
      .select(
        "id,name,level_index,active_asset_id,floor_assets!floor_assets_floor_id_fkey(id,kind,format,storage_path,original_filename,width,height)",
      )
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("level_index"),
    sb
      .from("nodes")
      .select("id,floor_id,title,page_index,x_pct,y_pct,x,y,updated_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    sb
      .from("media_assets")
      .select("id,kind,node_id,captured_at_ms,storage_path")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("captured_at_ms", { ascending: true }),
    sb
      .from("notes")
      .select("id,node_id,floor_id,walkthrough_id,input_kind,text,updated_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    sb
      .from("audio_recordings")
      .select("id,duration_ms,storage_path,started_at,ended_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("started_at", { ascending: false }),
    sb
      .from("transcripts")
      .select("id,recording_id,kind,storage_path,created_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    sb
      .from("action_items")
      .select("id,transcript_id,title,status,created_at")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
  ]);

  // Sign storage URLs using whichever client we have (service or anon).
  const floorsWithUrls = await Promise.all(
    ((floors as FloorRecord[] | null) ?? []).map(async (floor) => ({
      ...floor,
      floor_assets: await Promise.all(
        (floor.floor_assets ?? []).map(async (asset) => ({
          ...asset,
          signedUrl: await signedUrlVia(sb, asset.storage_path),
        })),
      ),
    })),
  );

  type RawNode = {
    id: string;
    floor_id: string;
    title: string;
    page_index: number | null;
    x_pct: number | null;
    y_pct: number | null;
    x: number | null;
    y: number | null;
    updated_at: string;
  };
  const mappedNodes: NodeRecord[] = ((nodes as RawNode[] | null) ?? []).map(
    (row) => ({
      id: row.id,
      floor_id: row.floor_id,
      title: row.title,
      pageIndex: row.page_index ?? 0,
      xPct: Number(row.x_pct ?? 0),
      yPct: Number(row.y_pct ?? 0),
      updated_at: row.updated_at,
    }),
  );

  type RawMedia = {
    id: string;
    kind: string;
    node_id: string | null;
    captured_at_ms: number;
    storage_path: string;
  };
  const allMedia: MediaRecord[] = await Promise.all(
    ((mediaAssets as RawMedia[] | null) ?? []).map(async (m) => ({
      id: m.id,
      kind: m.kind as MediaRecord["kind"],
      node_id: m.node_id,
      captured_at_ms: m.captured_at_ms,
      storage_path: m.storage_path,
      signedUrl: await signedUrlVia(sb, m.storage_path),
    })),
  );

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

  type RawNote = {
    id: string;
    node_id: string | null;
    floor_id: string | null;
    walkthrough_id: string;
    input_kind: string;
    text: string | null;
    updated_at: string;
  };
  const allNotes: NoteRecord[] = ((notes as RawNote[] | null) ?? []).map(
    (n) => ({
      id: n.id,
      node_id: n.node_id,
      floor_id: n.floor_id,
      walkthrough_id: n.walkthrough_id,
      input_kind: n.input_kind,
      text: n.text,
      updated_at: n.updated_at,
    }),
  );

  const nodeNotes: Record<string, NoteRecord> = {};
  let walkthroughNotes: NoteRecord | null = null;
  for (const note of allNotes) {
    if (note.node_id) {
      const existing = nodeNotes[note.node_id];
      if (!existing || note.updated_at > existing.updated_at) {
        nodeNotes[note.node_id] = note;
      }
    } else if (!note.floor_id) {
      if (!walkthroughNotes || note.updated_at > walkthroughNotes.updated_at) {
        walkthroughNotes = note;
      }
    }
  }

  const recordingsList =
    (audioRecordings as AudioRecordingRecord[] | null) ?? [];
  const activeRecording =
    recordingsList.find((r) => r.ended_at === null) ?? null;
  const latestCompletedRecording =
    recordingsList.find((r) => r.ended_at !== null) ?? null;
  const transcriptList = (transcripts as TranscriptRecord[] | null) ?? [];
  const actionItemList = (actionItems as ActionItemRecord[] | null) ?? [];
  const hasCleanedTranscript = transcriptList.some(
    (t) =>
      t.kind === "cleaned" &&
      (!latestCompletedRecording ||
        t.recording_id === latestCompletedRecording.id),
  );

  // Read share_link metadata (createdAt / expiresAt) for the banner.
  // We hit it via the service client if available; otherwise we display
  // an unknown-expiry banner.
  let linkMeta: ShareLinkMeta = { createdAt: null, expiresAt: null };
  if (serviceClient) {
    const { data: linkRow } = await serviceClient
      .from("share_links")
      .select("created_at, expires_at")
      .eq("token", token)
      .maybeSingle();
    if (linkRow) {
      linkMeta = {
        createdAt: linkRow.created_at,
        expiresAt: linkRow.expires_at,
      };
    }
  }

  const details: WalkthroughDetails = {
    id: walkthrough.id,
    name: walkthrough.name,
    address: walkthrough.address,
    status: walkthrough.status,
    updated_at: walkthrough.updated_at,
    owner_id: walkthrough.owner_id,
    floors: floorsWithUrls,
    shares: [],
    nodes: mappedNodes,
    nodeTypes: [],
    templates: [],
    mediaAssets: allMedia,
    notes: allNotes,
    audioRecordings: recordingsList,
    transcripts: transcriptList,
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: actionItemList,
    nodeMedia,
    nodeAudio,
    globalMedia,
    nodeNotes,
    walkthroughNotes,
    activeRecording,
    latestCompletedRecording,
    hasCleanedTranscript,
    // Phase 5 / VIEW-08 — readonly viewers get empty playback timeline +
    // zero canvas annotations for now (SHARE-03 follow-up will add a
    // SECURITY DEFINER bundle that includes these). The viewer's
    // PlaybackTimeline / StrokeLayer render no-ops on empty input.
    audioRanges: [],
    annotationsByPage: {},
  };

  return { details, linkMeta };
}

// Build a service-role client (RLS-bypassing) IF the env var is configured.
// Returning null falls back to the anon client; share viewers will then see
// only the walkthrough header. This keeps the build green even when the
// service role isn't deployed (e.g. local dev without the secret set).
async function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  // Lazy import to avoid bundling on the client.
  const { createClient: createServiceRole } = await import(
    "@supabase/supabase-js"
  );
  return createServiceRole(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function signedUrlVia(
  // The supabase client surface used here is the same on anon + service
  // role; we only need .storage.from(bucket).createSignedUrl(path, ttl).
  sb: { storage: { from: (b: string) => { createSignedUrl: (p: string, ttl: number) => Promise<{ data: { signedUrl: string } | null; error: unknown }> } } },
  storagePath: string,
): Promise<string | null> {
  const { data } = await sb.storage
    .from("walkthrough-assets")
    .createSignedUrl(storagePath, 60 * 60 * 24);
  return data?.signedUrl ?? null;
}

// SHARE-01 — readonly viewers receive empty audioRanges + annotationsByPage.
// The PlaybackTimeline / StrokeLayer components render no-ops on empty
// input. SHARE-03 (follow-up) will add SECURITY DEFINER RPCs that bundle
// these tables for share-link viewers.
