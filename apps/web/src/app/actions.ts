"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import {
  floorAssetFormatForFile,
  storagePathForFloorUpload,
} from "@/lib/floor-assets";
import { createClient } from "@/utils/supabase/server";

// ---------------------------------------------------------------------------
// Type exports for the new client-orchestrator-driven Server Actions.
// These three actions return discriminated-union results — they MUST NEVER
// call redirect() mid-flow (CONC-01 root-cause fix; see 02-PLAN-02 §objective).
// ---------------------------------------------------------------------------

export type CreateSignedUploadUrlInput = {
  fileName: string;
  fileSize: number;
  fileType: string;
};

export type CreateSignedUploadUrlResult =
  | {
      ok: true;
      walkthroughId: string;
      floorId: string;
      assetId: string;
      uploadUrl: string;
      storagePath: string;
    }
  | { ok: false; reason: string };

export type RegisterFloorAssetResult =
  | { ok: true }
  | { ok: false; reason: string };

export type GenerateReadOnlyShareLinkResult =
  | { ok: true; url: string }
  | { ok: false; reason: string };

export type RenameWalkthroughResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };

export type DeleteWalkthroughsResult =
  | { ok: true; deleted: number }
  | { ok: false; reason: string };

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const SVG_PREFIX_RE =
  /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;

// ---------------------------------------------------------------------------
// FORM-DRIVEN ACTIONS (legacy callers still use <form action={...}>).
// These keep their (formData) => redirect() shape, but the inner
// uploadFloorPlan helper now THROWS instead of redirecting mid-flow — the
// outer action catches and emits a single redirect at the end.
// ---------------------------------------------------------------------------

function isNextRedirectError(err: unknown): boolean {
  // redirect() throws an Error whose message contains the internal
  // "NEXT_REDIRECT" marker. Re-throwing lets Next.js's framework handler
  // catch it. Source: node_modules/next/dist/docs/01-app/03-api-reference/04-functions/redirect.md
  return err instanceof Error && err.message.includes("NEXT_REDIRECT");
}

export async function createWalkthroughAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const floorPlan = formData.get("floorPlan");

  if (!(floorPlan instanceof File) || floorPlan.size === 0) {
    redirect("/?error=Choose%20a%20PDF%20or%20image%20to%20start");
  }

  try {
    const name = deriveWalkthroughName({ fileName: floorPlan.name });

    const { data: walkthrough, error } = await supabase
      .from("walkthroughs")
      .insert({
        owner_id: user.id,
        client_id: randomUUID(),
        name,
        address: null,
        status: "field-ready",
      })
      .select("id")
      .single();

    if (error || !walkthrough) {
      throw new Error(error?.message ?? "Create failed");
    }

    await supabase.from("node_types").insert({
      owner_id: user.id,
      walkthrough_id: walkthrough.id,
      client_id: randomUUID(),
      name: "Default",
      color: "#2563eb",
    });

    await uploadFloorPlan({
      userId: user.id,
      walkthroughId: walkthrough.id,
      floorName: name,
      file: floorPlan,
      levelIndex: 0,
    });

    revalidatePath("/");
    redirect(`/walkthroughs/${walkthrough.id}`);
  } catch (err) {
    if (isNextRedirectError(err)) throw err;
    const reason = err instanceof Error ? err.message : "Create failed";
    redirect(`/?error=${encodeURIComponent(reason)}`);
  }
}

export async function updateWalkthroughDetailsAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim() || null;

  if (!name) {
    redirect(`/walkthroughs/${walkthroughId}?error=Name%20cannot%20be%20blank`);
  }

  const { error } = await supabase
    .from("walkthroughs")
    .update({ name, address })
    .eq("id", walkthroughId)
    .eq("owner_id", user.id);

  if (error) {
    redirect(`/walkthroughs/${walkthroughId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath("/");
  revalidatePath(`/walkthroughs/${walkthroughId}`);
  redirect(`/walkthroughs/${walkthroughId}`);
}

export async function addFloorPlanAction(formData: FormData) {
  const user = await requireUser();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const floorName = String(formData.get("floorName") ?? "").trim() || "New floor";
  const levelIndex = Number(formData.get("levelIndex") ?? 0);
  const floorPlan = formData.get("floorPlan");

  if (!(floorPlan instanceof File) || floorPlan.size === 0) {
    redirect(`/walkthroughs/${walkthroughId}?error=Choose%20a%20floor%20plan`);
  }

  try {
    await uploadFloorPlan({
      userId: user.id,
      walkthroughId,
      floorName,
      file: floorPlan,
      levelIndex: Number.isFinite(levelIndex) ? levelIndex : 0,
    });

    revalidatePath(`/walkthroughs/${walkthroughId}`);
    redirect(`/walkthroughs/${walkthroughId}`);
  } catch (err) {
    if (isNextRedirectError(err)) throw err;
    const reason = err instanceof Error ? err.message : "Upload failed";
    redirect(`/walkthroughs/${walkthroughId}?error=${encodeURIComponent(reason)}`);
  }
}

export async function inviteViewerAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const inviteeEmail = String(formData.get("inviteeEmail") ?? "").trim();

  if (!inviteeEmail) {
    redirect(`/walkthroughs/${walkthroughId}?error=Email%20is%20required`);
  }

  const { error } = await supabase.from("walkthrough_shares").upsert(
    {
      walkthrough_id: walkthroughId,
      owner_id: user.id,
      invitee_email: inviteeEmail,
      role: "viewer",
      revoked_at: null,
    },
    { onConflict: "walkthrough_id,invitee_email" },
  );

  if (error) {
    redirect(`/walkthroughs/${walkthroughId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath(`/walkthroughs/${walkthroughId}`);
  redirect(`/walkthroughs/${walkthroughId}`);
}

// ---------------------------------------------------------------------------
// CLIENT-ORCHESTRATOR-DRIVEN ACTIONS (called from upload-flow.ts).
// Return { ok, reason } discriminated unions; NEVER call redirect().
// ---------------------------------------------------------------------------

export async function createSignedUploadUrlAction(
  input: CreateSignedUploadUrlInput,
): Promise<CreateSignedUploadUrlResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // (b) Empty-file guard
  if (!Number.isFinite(input.fileSize) || input.fileSize <= 0) {
    return { ok: false, reason: "Empty file" };
  }
  // (c) 100 MB cap
  if (input.fileSize > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: "File too large — 100 MB max." };
  }

  // (d) Re-derive format SERVER-SIDE — never trust input.fileType for routing.
  const lowerName = input.fileName.toLowerCase();
  if (lowerName.endsWith(".svg") || input.fileType === "image/svg+xml") {
    return {
      ok: false,
      reason: "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC",
    };
  }
  let format: ReturnType<typeof floorAssetFormatForFile>;
  try {
    format = floorAssetFormatForFile({
      name: input.fileName,
      type: input.fileType,
    } as File);
  } catch (err) {
    const reason =
      err instanceof Error
        ? err.message
        : "Unsupported format — try PDF, PNG, JPG, or HEIC.";
    return { ok: false, reason };
  }

  const walkthroughId = randomUUID();
  const floorId = randomUUID();
  const assetId = randomUUID();

  const storagePath = storagePathForFloorUpload({
    ownerId: user.id,
    walkthroughId,
    assetId,
    kind: "source",
    file: { name: input.fileName, type: input.fileType } as File,
  });

  const name = deriveWalkthroughName({ fileName: input.fileName });

  // (h-k) Insert metadata rows BEFORE generating the signed URL — order:
  // walkthroughs → floors → floor_assets. Roll back in reverse order on failure.
  const { error: walkthroughErr } = await supabase
    .from("walkthroughs")
    .insert({
      id: walkthroughId,
      owner_id: user.id,
      client_id: randomUUID(),
      name,
      address: null,
      status: "field-ready",
    });

  if (walkthroughErr) {
    console.error(
      "[createSignedUploadUrlAction] walkthroughs insert failed",
      { reason: walkthroughErr.message, fileName: input.fileName },
    );
    return { ok: false, reason: walkthroughErr.message };
  }

  const { error: floorErr } = await supabase.from("floors").insert({
    id: floorId,
    owner_id: user.id,
    walkthrough_id: walkthroughId,
    client_id: randomUUID(),
    name,
    level_index: 0,
  });

  if (floorErr) {
    console.error(
      "[createSignedUploadUrlAction] floors insert failed — rolling back walkthroughs row",
      { reason: floorErr.message, walkthroughId, fileName: input.fileName },
    );
    await supabase
      .from("walkthroughs")
      .delete()
      .eq("id", walkthroughId)
      .eq("owner_id", user.id);
    return { ok: false, reason: floorErr.message };
  }

  const { error: assetErr } = await supabase.from("floor_assets").insert({
    id: assetId,
    owner_id: user.id,
    walkthrough_id: walkthroughId,
    floor_id: floorId,
    client_id: randomUUID(),
    kind: "source",
    format,
    storage_path: storagePath,
    original_filename: input.fileName,
  });

  if (assetErr) {
    console.error(
      "[createSignedUploadUrlAction] floor_assets insert failed — rolling back floors + walkthroughs rows",
      {
        reason: assetErr.message,
        walkthroughId,
        floorId,
        assetId,
        fileName: input.fileName,
      },
    );
    await supabase
      .from("floors")
      .delete()
      .eq("id", floorId)
      .eq("owner_id", user.id);
    await supabase
      .from("walkthroughs")
      .delete()
      .eq("id", walkthroughId)
      .eq("owner_id", user.id);
    return { ok: false, reason: assetErr.message };
  }

  // (l) Three inserts succeeded — now generate the signed upload URL.
  const { data: signed, error: signErr } = await supabase.storage
    .from("walkthrough-assets")
    .createSignedUploadUrl(storagePath);

  if (signErr || !signed) {
    console.error(
      "[createSignedUploadUrlAction] createSignedUploadUrl failed — rolling back all three rows",
      {
        reason: signErr?.message ?? "no signedUrl returned",
        walkthroughId,
        floorId,
        assetId,
        storagePath,
        fileName: input.fileName,
      },
    );
    // Roll back all three inserts in reverse order.
    await supabase
      .from("floor_assets")
      .delete()
      .eq("id", assetId)
      .eq("owner_id", user.id);
    await supabase
      .from("floors")
      .delete()
      .eq("id", floorId)
      .eq("owner_id", user.id);
    await supabase
      .from("walkthroughs")
      .delete()
      .eq("id", walkthroughId)
      .eq("owner_id", user.id);
    return {
      ok: false,
      reason: signErr?.message ?? "Failed to create signed upload URL",
    };
  }

  // (m) NOTE: do NOT revalidatePath here — the walkthrough is not "complete"
  // until registerFloorAssetAction confirms the bytes uploaded.
  return {
    ok: true,
    walkthroughId,
    floorId,
    assetId,
    uploadUrl: signed.signedUrl,
    storagePath,
  };
}

export async function registerFloorAssetAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<RegisterFloorAssetResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // (b) Server-side magic-byte SVG check (T-02-02-07 belt-and-suspenders).
  const { data: assetRow } = await supabase
    .from("floor_assets")
    .select("storage_path")
    .eq("id", input.assetId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!assetRow) {
    console.error(
      "[registerFloorAssetAction] asset row not found",
      { assetId: input.assetId, walkthroughId: input.walkthroughId },
    );
    return { ok: false, reason: "Asset not found." };
  }

  const { data: blob, error: dlErr } = await supabase.storage
    .from("walkthrough-assets")
    .download(assetRow.storage_path);

  if (dlErr || !blob) {
    console.error(
      "[registerFloorAssetAction] storage download failed — bytes likely never uploaded",
      {
        reason: dlErr?.message ?? "no blob returned",
        storagePath: assetRow.storage_path,
        walkthroughId: input.walkthroughId,
      },
    );
    return {
      ok: false,
      reason: dlErr?.message ?? "Failed to read uploaded bytes.",
    };
  }

  const head = await blob.slice(0, 64).arrayBuffer();
  const text = new TextDecoder("utf-8", { fatal: false }).decode(head);
  if (SVG_PREFIX_RE.test(text)) {
    console.error(
      "[registerFloorAssetAction] server-side SVG sniff matched — rolling back walkthrough/floor/asset",
      {
        storagePath: assetRow.storage_path,
        walkthroughId: input.walkthroughId,
        prefix: text.slice(0, 64),
      },
    );
    // Delete the storage object FIRST, then roll back metadata rows.
    await supabase.storage
      .from("walkthrough-assets")
      .remove([assetRow.storage_path]);
    await supabase
      .from("floor_assets")
      .delete()
      .eq("id", input.assetId)
      .eq("owner_id", user.id);
    await supabase
      .from("floors")
      .delete()
      .eq("id", input.floorId)
      .eq("owner_id", user.id);
    await supabase
      .from("walkthroughs")
      .delete()
      .eq("id", input.walkthroughId)
      .eq("owner_id", user.id);
    return { ok: false, reason: "Upload rejected: SVG content detected." };
  }

  // (c) UNCONDITIONAL active_asset_id update — this is the line-206 bug fix
  // from the legacy uploadFloorPlan helper. PDFs need active_asset_id set so
  // getWalkthroughDetails can find the source asset.
  const { error: updateErr } = await supabase
    .from("floors")
    .update({ active_asset_id: input.assetId })
    .eq("id", input.floorId)
    .eq("owner_id", user.id);

  if (updateErr) {
    console.error(
      "[registerFloorAssetAction] floors.active_asset_id update failed — walkthrough left in inconsistent state",
      {
        reason: updateErr.message,
        floorId: input.floorId,
        assetId: input.assetId,
        walkthroughId: input.walkthroughId,
      },
    );
    return { ok: false, reason: updateErr.message };
  }

  // (e) Now safe to revalidate — walkthrough is fully assembled.
  revalidatePath("/");
  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true };
}

export async function generateReadOnlyShareLinkAction(input: {
  walkthroughId: string;
}): Promise<GenerateReadOnlyShareLinkResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, reason: "Walkthrough not found." };
  }

  const base = process.env.NEXT_PUBLIC_APP_URL ?? "";
  if (!base) {
    return { ok: false, reason: "App URL not configured." };
  }

  const url = `${base}/walkthroughs/${input.walkthroughId}`;
  return { ok: true, url };
}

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

  // (b) Collect storage paths for owned walkthroughs' floor_assets.
  const { data: assets, error: assetsErr } = await supabase
    .from("floor_assets")
    .select("storage_path")
    .in("walkthrough_id", ownedIds)
    .eq("owner_id", user.id);

  if (assetsErr) {
    return { ok: false, reason: assetsErr.message };
  }

  const storagePaths = (assets ?? [])
    .map((a) => a.storage_path)
    .filter((p): p is string => typeof p === "string" && p.length > 0);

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

// ---------------------------------------------------------------------------
// LEGACY HELPER — used only by createWalkthroughAction and addFloorPlanAction
// (form-driven flows). The new dropzone uses the signed-URL flow above and
// does NOT call this. Throws Error instead of redirect() so the outer action
// can convert errors to a single end-of-action redirect.
// ---------------------------------------------------------------------------

type UploadFloorPlanInput = {
  userId: string;
  walkthroughId: string;
  floorName: string;
  file: File;
  levelIndex: number;
};

async function uploadFloorPlan(input: UploadFloorPlanInput) {
  const supabase = await createClient();
  const format = floorAssetFormatForFile(input.file);
  const floorId = randomUUID();
  const assetId = randomUUID();
  const storagePath = storagePathForFloorUpload({
    ownerId: input.userId,
    walkthroughId: input.walkthroughId,
    assetId,
    kind: "source",
    file: input.file,
  });

  const { error: uploadError } = await supabase.storage
    .from("walkthrough-assets")
    .upload(storagePath, input.file, {
      contentType: input.file.type || "application/octet-stream",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message ?? "Upload failed");
  }

  const { error: floorError } = await supabase.from("floors").insert({
    id: floorId,
    owner_id: input.userId,
    walkthrough_id: input.walkthroughId,
    client_id: randomUUID(),
    name: input.floorName,
    level_index: input.levelIndex,
  });

  if (floorError) {
    throw new Error(floorError.message ?? "Failed to insert floor row");
  }

  const { error: assetError } = await supabase.from("floor_assets").insert({
    id: assetId,
    owner_id: input.userId,
    walkthrough_id: input.walkthroughId,
    floor_id: floorId,
    client_id: randomUUID(),
    kind: "source",
    format,
    storage_path: storagePath,
    original_filename: input.file.name,
  });

  if (assetError) {
    throw new Error(assetError.message ?? "Failed to insert floor_asset row");
  }

  // UNCONDITIONAL active_asset_id update — line-206 PDF special-case removed
  // (RESEARCH.md §Q5). PDFs are now treated consistently with images.
  await supabase
    .from("floors")
    .update({ active_asset_id: assetId })
    .eq("id", floorId)
    .eq("owner_id", input.userId);
}
