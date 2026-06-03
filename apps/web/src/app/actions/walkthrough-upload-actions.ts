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
import { planConfigFor, type AccountPlan } from "@/lib/account-plan";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import {
  removeWalkthroughStorageObject,
  validateUploadedWalkthroughObject,
} from "@/lib/uploaded-object-validation";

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

export type CancelFloorAssetUploadResult =
  | { ok: true }
  | { ok: false; reason: string };

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const ALLOWED_FLOOR_ASSET_MIME = new Set([
  "application/pdf",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const SVG_PREFIX_RE =
  /^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i;




async function assertCanCreateWalkthrough(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  plan: AccountPlan;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const limit = planConfigFor(input.plan ?? "free").activeWalkthroughLimit;
  if (limit === null) return { ok: true };
  const { count, error } = await input.supabase
    .from("walkthroughs")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", input.userId)
    .is("deleted_at", null);
  if (error) return { ok: false, reason: error.message };
  if ((count ?? 0) >= limit) {
    return {
      ok: false,
      reason: `Free accounts are limited to ${limit} active walkthroughs. Upgrade to Pro for unlimited walkthroughs.`,
    };
  }
  return { ok: true };
}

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

async function activeOrganizationIdForUser(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data?.organization_id ?? null;
}

async function fileHasSvgPrefix(file: File): Promise<boolean> {
  const head = await file.slice(0, 512).arrayBuffer();
  const text = new TextDecoder("utf-8", { fatal: false }).decode(head);
  return SVG_PREFIX_RE.test(text);
}

export async function createWalkthroughAction(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();
  const floorPlan = formData.get("floorPlan");

  if (!(floorPlan instanceof File) || floorPlan.size === 0) {
    redirect("/?error=Choose%20a%20PDF%20or%20image%20to%20start");
  }
  if (floorPlan.size > MAX_UPLOAD_BYTES) {
    redirect("/?error=File%20too%20large%20%E2%80%94%20100%20MB%20max.");
  }
  if (await fileHasSvgPrefix(floorPlan)) {
    redirect("/?error=Upload%20rejected%3A%20SVG%20content%20detected.");
  }

  try {
    const organizationId = await activeOrganizationIdForUser(supabase, user.id);
    const walkthroughQuota = await assertCanCreateWalkthrough({
      supabase,
      userId: user.id,
      plan: user.accountPlan,
    });
    if (!walkthroughQuota.ok) throw new Error(walkthroughQuota.reason);
    const storageQuota = await assertWalkthroughStorageAvailable({
      supabase,
      plan: user.accountPlan,
      additionalBytes: floorPlan.size,
    });
    if (!storageQuota.ok) throw new Error(storageQuota.reason);

    const name = deriveWalkthroughName({ fileName: floorPlan.name });

    const { data: walkthrough, error } = await supabase
      .from("walkthroughs")
      .insert({
        owner_id: user.id,
        organization_id: organizationId,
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
      organization_id: organizationId,
      walkthrough_id: walkthrough.id,
      client_id: randomUUID(),
      name: "Default",
      color: "#2563eb",
    });

    await uploadFloorPlan({
      userId: user.id,
      organizationId,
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
  if (floorPlan.size > MAX_UPLOAD_BYTES) {
    redirect(`/walkthroughs/${walkthroughId}?error=File%20too%20large%20%E2%80%94%20100%20MB%20max.`);
  }
  if (await fileHasSvgPrefix(floorPlan)) {
    redirect(`/walkthroughs/${walkthroughId}?error=Upload%20rejected%3A%20SVG%20content%20detected.`);
  }

  try {
    const supabase = await createClient();
    const organizationId = await activeOrganizationIdForUser(supabase, user.id);
    const storageQuota = await assertWalkthroughStorageAvailable({
      supabase,
      plan: user.accountPlan,
      additionalBytes: floorPlan.size,
    });
    if (!storageQuota.ok) throw new Error(storageQuota.reason);

    await uploadFloorPlan({
      userId: user.id,
      organizationId,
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
  const walkthroughQuota = await assertCanCreateWalkthrough({
    supabase,
    userId: user.id,
    plan: user.accountPlan,
  });
  if (!walkthroughQuota.ok) return walkthroughQuota;
  const storageQuota = await assertWalkthroughStorageAvailable({
    supabase,
    plan: user.accountPlan,
    additionalBytes: input.fileSize,
  });
  if (!storageQuota.ok) return storageQuota;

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
  const organizationId = await activeOrganizationIdForUser(supabase, user.id);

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
      organization_id: organizationId,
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
    organization_id: organizationId,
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
    organization_id: organizationId,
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

  const signedStoragePath = signed.path || storagePath;
  if (signedStoragePath !== storagePath) {
    const { error: pathErr } = await supabase
      .from("floor_assets")
      .update({ storage_path: signedStoragePath })
      .eq("id", assetId)
      .eq("owner_id", user.id);
    if (pathErr) {
      console.error(
        "[createSignedUploadUrlAction] canonical storage path update failed — rolling back all three rows",
        {
          reason: pathErr.message,
          walkthroughId,
          floorId,
          assetId,
          storagePath,
          signedStoragePath,
          fileName: input.fileName,
        },
      );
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
      return { ok: false, reason: pathErr.message };
    }
  }

  // (m) NOTE: do NOT revalidatePath here — the walkthrough is not "complete"
  // until registerFloorAssetAction confirms the bytes uploaded.
  return {
    ok: true,
    walkthroughId,
    floorId,
    assetId,
    uploadUrl: signed.signedUrl,
    storagePath: signedStoragePath,
  };
}

export async function registerFloorAssetAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<RegisterFloorAssetResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: assetRow, error: assetErr } = await supabase
    .from("floor_assets")
    .select("storage_path")
    .eq("id", input.assetId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (assetErr || !assetRow) {
    console.error(
      "[registerFloorAssetAction] asset row not found",
      {
        assetId: input.assetId,
        walkthroughId: input.walkthroughId,
        reason: assetErr?.message ?? null,
      },
    );
    return { ok: false, reason: assetErr?.message ?? "Asset not found." };
  }

  const uploadValidation = await validateFloorAssetUploadWithFallback({
    supabase,
    storagePath: assetRow.storage_path,
    plan: user.accountPlan,
  });
  const { actualUpload, storagePath } = uploadValidation;
  if (!actualUpload.ok) {
    console.error(
      "[registerFloorAssetAction] uploaded object validation failed — rolling back walkthrough/floor/asset",
      {
        storagePath,
        walkthroughId: input.walkthroughId,
        reason: actualUpload.reason,
      },
    );
    await removeUploadedFloorAssetCandidates(supabase, assetRow.storage_path);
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
    return { ok: false, reason: actualUpload.reason };
  }

  if (storagePath !== assetRow.storage_path) {
    const { error: pathErr } = await supabase
      .from("floor_assets")
      .update({ storage_path: storagePath })
      .eq("id", input.assetId)
      .eq("owner_id", user.id);
    if (pathErr) {
      console.error(
        "[registerFloorAssetAction] canonical storage path update failed",
        {
          reason: pathErr.message,
          assetId: input.assetId,
          storagePath,
          previousStoragePath: assetRow.storage_path,
          walkthroughId: input.walkthroughId,
        },
      );
      return { ok: false, reason: pathErr.message };
    }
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

async function validateFloorAssetUploadWithFallback(input: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  storagePath: string;
  plan: AccountPlan;
}): Promise<{
  actualUpload: Awaited<ReturnType<typeof validateUploadedWalkthroughObject>>;
  storagePath: string;
}> {
  const first = await validateUploadedWalkthroughObject({
    supabase: input.supabase,
    storagePath: input.storagePath,
    maxBytes: MAX_UPLOAD_BYTES,
    plan: input.plan,
    rejectSvg: true,
    allowedMimeTypes: ALLOWED_FLOOR_ASSET_MIME,
  });
  if (first.ok) return { actualUpload: first, storagePath: input.storagePath };

  const decodedPath = decodedStoragePathCandidate(input.storagePath);
  if (!decodedPath || !isMissingUploadedObject(first.reason)) {
    return { actualUpload: first, storagePath: input.storagePath };
  }

  const fallback = await validateUploadedWalkthroughObject({
    supabase: input.supabase,
    storagePath: decodedPath,
    maxBytes: MAX_UPLOAD_BYTES,
    plan: input.plan,
    rejectSvg: true,
    allowedMimeTypes: ALLOWED_FLOOR_ASSET_MIME,
  });
  return { actualUpload: fallback, storagePath: decodedPath };
}

function decodedStoragePathCandidate(storagePath: string): string | null {
  if (!storagePath.includes("%")) return null;
  try {
    const decoded = decodeURIComponent(storagePath);
    return decoded === storagePath ? null : decoded;
  } catch {
    return null;
  }
}

function isMissingUploadedObject(reason: string) {
  return /not found|not exist|missing/i.test(reason);
}

async function removeUploadedFloorAssetCandidates(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storagePath: string,
) {
  const paths = [storagePath];
  const decodedPath = decodedStoragePathCandidate(storagePath);
  if (decodedPath) paths.push(decodedPath);
  await Promise.all(paths.map((path) => removeWalkthroughStorageObject(supabase, path)));
}

export async function cancelFloorAssetUploadAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<CancelFloorAssetUploadResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: assetRow, error: assetErr } = await supabase
    .from("floor_assets")
    .select("storage_path")
    .eq("id", input.assetId)
    .eq("floor_id", input.floorId)
    .eq("walkthrough_id", input.walkthroughId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (assetErr) return { ok: false, reason: assetErr.message };

  if (assetRow?.storage_path) {
    await removeWalkthroughStorageObject(supabase, assetRow.storage_path);
  }

  const { error: deleteErr } = await supabase
    .from("walkthroughs")
    .delete()
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id);
  if (deleteErr) return { ok: false, reason: deleteErr.message };

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Form upload helper — used only by createWalkthroughAction and addFloorPlanAction
// (form-driven flows). The new dropzone uses the signed-URL flow above and
// does NOT call this. Throws Error instead of redirect() so the outer action
// can convert errors to a single end-of-action redirect.
// ---------------------------------------------------------------------------

type UploadFloorPlanInput = {
  userId: string;
  organizationId: string | null;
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
    organization_id: input.organizationId,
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
    organization_id: input.organizationId,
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
