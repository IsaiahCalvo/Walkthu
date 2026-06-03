"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

export type RenameWalkthroughResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export type DeleteWalkthroughsResult =
  | { ok: true; deleted: number }
  | { ok: false; reason: string };

export async function renameWalkthroughAction(input: {
  walkthroughId: string;
  name: string;
}): Promise<RenameWalkthroughResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const trimmed = input.name.trim();
  if (!trimmed) {
    return { ok: false, reason: "Name cannot be blank." };
  }
  if (trimmed.length > 200) {
    return { ok: false, reason: "Name is too long (max 200 chars)." };
  }
  // Defensive: strip ASCII control chars (0x00–0x1F) other than space.
  // Tab/newline in a title input would either be sanitized by the browser
  // <input type="text"> or — if synthesized via the Server Action call —
  // need to be rejected here. The character-class form `[\x00-\x1f]` covers
  // the entire C0 control range WITHOUT rejecting hyphens (an early draft
  // wrote `[-\x1f]` which collapsed to "hyphen OR \x1f" and rejected real
  // walkthrough names like "Collier NYC - 120 East 23rd Street").
  // (no-control-regex is not enabled by the project's eslint config; no
  // disable directive needed.)
  if (/[\x00-\x1f]/.test(trimmed)) {
    return { ok: false, reason: "Name contains invalid characters." };
  }

  const { data, error } = await supabase
    .from("walkthroughs")
    .update({ name: trimmed })
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .select("updated_at")
    .single();

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Save failed." };
  }

  revalidatePath("/");
  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true, updatedAt: data.updated_at };
}

// ---------------------------------------------------------------------------
// Plan 02-06 FIX 2: bulk delete from Home tab.
// Schema (20260425153252_phase1_capture_schema.sql) declares ON DELETE CASCADE
// from walkthroughs to: floors, walkthrough_shares, floor_assets, nodes, notes,
// node_links, node_types, media_assets, audio_recordings, audio_ranges,
// transcripts, action_items, movement_paths. So a single
// `delete from walkthroughs where id = any(ids) and owner_id = auth.uid()`
// cleans up every DB row. Storage objects live OUTSIDE the SQL FK graph and
// must be deleted explicitly via the Storage API.
// ---------------------------------------------------------------------------

export async function deleteWalkthroughsAction(
  ids: string[],
): Promise<DeleteWalkthroughsResult> {
  const user = await requireUser();
  const supabase = await createClient();

  if (!Array.isArray(ids) || ids.length === 0) {
    return { ok: true, deleted: 0 };
  }

  // (a) Ownership filter: pull only the ids the caller actually owns.
  const { data: owned, error: ownErr } = await supabase
    .from("walkthroughs")
    .select("id")
    .in("id", ids)
    .eq("owner_id", user.id);

  if (ownErr) {
    return { ok: false, reason: ownErr.message };
  }

  const ownedIds = (owned ?? []).map((row) => row.id);
  if (ownedIds.length === 0) {
    // None matched — caller doesn't own any of these (or they don't exist).
    return { ok: true, deleted: 0 };
  }

  // (b) Collect storage paths for all owned storage-backed walkthrough rows.
  const storagePathsResult = await storagePathsForWalkthroughDeletion({
    supabase,
    ownerId: user.id,
    walkthroughIds: ownedIds,
  });
  if (!storagePathsResult.ok) return storagePathsResult;
  const storagePaths = storagePathsResult.storagePaths;

  // (c) Delete storage objects FIRST. Per the spec: if Storage cleanup fails
  // for one object, log and continue — don't block DB rows. The Storage
  // delete API is best-effort and may leave orphans on partial failure;
  // those are recoverable later via a janitor sweep, but losing the DB row
  // would be much harder to recover from.
  if (storagePaths.length > 0) {
    const { error: storageErr } = await supabase.storage
      .from("walkthrough-assets")
      .remove(storagePaths);
    if (storageErr) {
      // Best-effort log — Storage cleanup is non-blocking by design
      // (orphans are recoverable; lost DB rows are not).
      console.warn(
        `[deleteWalkthroughsAction] Storage cleanup partial failure: ${storageErr.message}`,
      );
    }
  }

  // (d) Cascade-delete the parent rows. The DB does the rest.
  const { error: delErr } = await supabase
    .from("walkthroughs")
    .delete()
    .in("id", ownedIds)
    .eq("owner_id", user.id);

  if (delErr) {
    return { ok: false, reason: delErr.message };
  }

  revalidatePath("/");
  return { ok: true, deleted: ownedIds.length };
}

async function storagePathsForWalkthroughDeletion(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  ownerId: string;
  walkthroughIds: string[];
}): Promise<
  | { ok: true; storagePaths: string[] }
  | { ok: false; reason: string }
> {
  const [floorAssets, mediaAssets, audioRecordings, transcripts, ttsAssets] =
    await Promise.all([
      selectStoragePaths(input, "floor_assets"),
      selectStoragePaths(input, "media_assets"),
      selectStoragePaths(input, "audio_recordings"),
      selectStoragePaths(input, "transcripts"),
      selectStoragePaths(input, "tts_assets"),
    ]);

  const failed = [
    floorAssets,
    mediaAssets,
    audioRecordings,
    transcripts,
    ttsAssets,
  ].find((result): result is { ok: false; reason: string } => !result.ok);
  if (failed) return failed;

  return {
    ok: true,
    storagePaths: [
      ...new Set(
        [floorAssets, mediaAssets, audioRecordings, transcripts, ttsAssets]
          .flatMap((result) => (result.ok ? result.storagePaths : []))
          .filter((path) => path.startsWith(`${input.ownerId}/`)),
      ),
    ],
  };
}

async function selectStoragePaths(
  input: {
    supabase: Awaited<ReturnType<typeof createClient>>;
    ownerId: string;
    walkthroughIds: string[];
  },
  table: string,
): Promise<
  | { ok: true; storagePaths: string[] }
  | { ok: false; reason: string }
> {
  const { data, error } = await input.supabase
    .from(table)
    .select("storage_path")
    .in("walkthrough_id", input.walkthroughIds)
    .eq("owner_id", input.ownerId);

  if (error) return { ok: false, reason: error.message };
  return {
    ok: true,
    storagePaths: (data ?? [])
      .map((row) => row.storage_path)
      .filter((path): path is string => typeof path === "string" && path.length > 0),
  };
}
