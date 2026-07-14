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
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  removeWalkthroughStorageObject,
  validateUploadedWalkthroughObject,
} from "@/lib/uploaded-object-validation";

// Client-orchestrated upload actions return results instead of redirecting so
// callers can finish or cancel each upload exactly once.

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
  { ok: true } | { ok: false; reason: string };

export type CancelFloorAssetUploadResult =
  { ok: true } | { ok: false; reason: string };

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

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId,
    permission: "write",
  });
  if (!access) {
    redirect(`/walkthroughs/${walkthroughId}?error=Walkthrough%20not%20found`);
  }

  const { error } = await supabase
    .from("walkthroughs")
    .update({ name, address })
    .eq("id", access.walkthroughId);

  if (error) {
    redirect(
      `/walkthroughs/${walkthroughId}?error=${encodeURIComponent(error.message)}`,
    );
  }

  revalidatePath("/");
  revalidatePath(`/walkthroughs/${walkthroughId}`);
  redirect(`/walkthroughs/${walkthroughId}`);
}

export async function addFloorPlanAction(formData: FormData) {
  const user = await requireUser();
  const walkthroughId = String(formData.get("walkthroughId") ?? "");
  const floorName =
    String(formData.get("floorName") ?? "").trim() || "New floor";
  const levelIndex = Number(formData.get("levelIndex") ?? 0);
  const floorPlan = formData.get("floorPlan");

  if (!(floorPlan instanceof File) || floorPlan.size === 0) {
    redirect(`/walkthroughs/${walkthroughId}?error=Choose%20a%20floor%20plan`);
  }
  if (floorPlan.size > MAX_UPLOAD_BYTES) {
    redirect(
      `/walkthroughs/${walkthroughId}?error=File%20too%20large%20%E2%80%94%20100%20MB%20max.`,
    );
  }
  if (await fileHasSvgPrefix(floorPlan)) {
    redirect(
      `/walkthroughs/${walkthroughId}?error=Upload%20rejected%3A%20SVG%20content%20detected.`,
    );
  }

  try {
    const supabase = await createClient();
    const access = await authorizeWalkthroughAction({
      supabase,
      userId: user.id,
      walkthroughId,
      permission: "write",
    });
    if (!access) throw new Error("Walkthrough not found.");
    const storageQuota = await assertWalkthroughStorageAvailable({
      supabase,
      plan: user.accountPlan,
      additionalBytes: floorPlan.size,
    });
    if (!storageQuota.ok) throw new Error(storageQuota.reason);

    await uploadFloorPlan({
      userId: user.id,
      organizationId: access.organizationId,
      walkthroughId: access.walkthroughId,
      floorName,
      file: floorPlan,
      levelIndex: Number.isFinite(levelIndex) ? levelIndex : 0,
    });

    revalidatePath(`/walkthroughs/${walkthroughId}`);
    redirect(`/walkthroughs/${walkthroughId}`);
  } catch (err) {
    if (isNextRedirectError(err)) throw err;
    const reason = err instanceof Error ? err.message : "Upload failed";
    redirect(
      `/walkthroughs/${walkthroughId}?error=${encodeURIComponent(reason)}`,
    );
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

  // Reject empty uploads before creating any metadata.
  if (!Number.isFinite(input.fileSize) || input.fileSize <= 0) {
    return { ok: false, reason: "Empty file" };
  }
  // Keep floor uploads within the same 100 MB server cap used at validation.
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

  // Re-derive format server-side; request MIME data is not trusted for routing.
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

  // Metadata and its private pending proof are created together. The proof is
  // consumed by either registration or cancellation and cannot be minted by a
  // browser mutating an existing walkthrough into an "unfinished" shape.
  const admin = createSupabaseAdminClient();
  const { data: scaffoldCreated, error: scaffoldErr } = await admin.rpc(
    "create_walkthrough_upload_scaffold",
    {
      p_walkthrough_id: walkthroughId,
      p_floor_id: floorId,
      p_asset_id: assetId,
      p_actor_id: user.id,
      p_organization_id: organizationId,
      p_walkthrough_client_id: randomUUID(),
      p_floor_client_id: randomUUID(),
      p_asset_client_id: randomUUID(),
      p_name: name,
      p_format: format,
      p_storage_path: storagePath,
      p_original_filename: input.fileName,
    },
  );
  if (scaffoldErr || scaffoldCreated !== true) {
    console.error("[createSignedUploadUrlAction] scaffold creation failed", {
      reason: scaffoldErr?.message ?? "scaffold was not created",
      fileName: input.fileName,
    });
    return { ok: false, reason: "Could not prepare this upload." };
  }

  // The exact reference now exists, so Storage can mint the upload capability.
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
    await rollbackUnfinishedWalkthroughUpload({
      userId: user.id,
      walkthroughId,
      floorId,
      assetId,
    });
    return {
      ok: false,
      reason: signErr?.message ?? "Failed to create signed upload URL",
    };
  }

  const signedStoragePath = signed.path || storagePath;
  if (signedStoragePath !== storagePath) {
    const { data: rebound, error: pathErr } = await admin.rpc(
      "rebind_walkthrough_upload_scaffold_path",
      {
        p_walkthrough_id: walkthroughId,
        p_floor_id: floorId,
        p_asset_id: assetId,
        p_actor_id: user.id,
        p_storage_path: signedStoragePath,
      },
    );
    if (pathErr || rebound !== true) {
      console.error(
        "[createSignedUploadUrlAction] canonical storage path update failed — rolling back all three rows",
        {
          reason: pathErr?.message ?? "scaffold path was not rebound",
          walkthroughId,
          floorId,
          assetId,
          storagePath,
          signedStoragePath,
          fileName: input.fileName,
        },
      );
      await rollbackUnfinishedWalkthroughUpload({
        userId: user.id,
        walkthroughId,
        floorId,
        assetId,
      });
      return { ok: false, reason: "Could not prepare this upload." };
    }
  }

  // Do not expose the walkthrough through revalidation until registration has
  // validated the uploaded bytes and activated the asset.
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
    .select("storage_path,walkthrough_id,floor_id,owner_id")
    .eq("id", input.assetId)
    .maybeSingle();

  if (
    assetErr ||
    !assetRow ||
    assetRow.walkthrough_id !== input.walkthroughId ||
    assetRow.floor_id !== input.floorId ||
    assetRow.owner_id !== user.id
  ) {
    console.error("[registerFloorAssetAction] asset row not found", {
      assetId: input.assetId,
      walkthroughId: input.walkthroughId,
      reason: assetErr?.message ?? null,
    });
    return { ok: false, reason: "Asset not found." };
  }
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: assetRow.walkthrough_id,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Asset not found." };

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
    await rollbackUnfinishedWalkthroughUpload({
      userId: user.id,
      walkthroughId: access.walkthroughId,
      floorId: input.floorId,
      assetId: input.assetId,
    });
    return { ok: false, reason: actualUpload.reason };
  }

  const admin = createSupabaseAdminClient();
  if (storagePath !== assetRow.storage_path) {
    const { data: rebound, error: pathErr } = await admin.rpc(
      "rebind_walkthrough_upload_scaffold_path",
      {
        p_walkthrough_id: access.walkthroughId,
        p_floor_id: input.floorId,
        p_asset_id: input.assetId,
        p_actor_id: user.id,
        p_storage_path: storagePath,
      },
    );
    if (pathErr || rebound !== true) {
      console.error(
        "[registerFloorAssetAction] canonical storage path update failed",
        {
          reason: pathErr?.message ?? "scaffold path was not rebound",
          assetId: input.assetId,
          storagePath,
          previousStoragePath: assetRow.storage_path,
          walkthroughId: input.walkthroughId,
        },
      );
      return { ok: false, reason: "Could not finalize this upload." };
    }
  }

  const { data: finalized, error: updateErr } = await admin.rpc(
    "finalize_walkthrough_upload_scaffold",
    {
      p_walkthrough_id: access.walkthroughId,
      p_floor_id: input.floorId,
      p_asset_id: input.assetId,
      p_actor_id: user.id,
      p_storage_path: storagePath,
    },
  );
  if (updateErr || finalized !== true) {
    console.error(
      "[registerFloorAssetAction] scaffold finalization failed",
      {
        reason: updateErr?.message ?? "scaffold was not finalized",
        floorId: input.floorId,
        assetId: input.assetId,
        walkthroughId: input.walkthroughId,
      },
    );
    return { ok: false, reason: "Could not finalize this upload." };
  }

  // The validated active asset makes the walkthrough ready for read models.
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
  await Promise.all(
    paths.map((path) => removeWalkthroughStorageObject(supabase, path)),
  );
}

async function rollbackUnfinishedWalkthroughUpload(input: {
  userId: string;
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const admin = createSupabaseAdminClient();
  const { data: storagePath, error } = await admin.rpc(
    "rollback_unfinished_walkthrough_upload",
    {
      p_walkthrough_id: input.walkthroughId,
      p_floor_id: input.floorId,
      p_asset_id: input.assetId,
      p_actor_id: input.userId,
    },
  );
  if (error || typeof storagePath !== "string" || !storagePath) {
    console.error("[rollbackUnfinishedWalkthroughUpload] rollback denied", {
      walkthroughId: input.walkthroughId,
      floorId: input.floorId,
      assetId: input.assetId,
      userId: input.userId,
      reason: error?.message ?? "scaffold is not actor-owned and unfinished",
    });
    return { ok: false, reason: "Upload cancellation is not allowed." };
  }

  await removeUploadedFloorAssetCandidates(admin, storagePath);
  return { ok: true };
}

export async function cancelFloorAssetUploadAction(input: {
  walkthroughId: string;
  floorId: string;
  assetId: string;
}): Promise<CancelFloorAssetUploadResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access)
    return { ok: false, reason: "Upload cancellation is not allowed." };

  return rollbackUnfinishedWalkthroughUpload({
    userId: user.id,
    walkthroughId: access.walkthroughId,
    floorId: input.floorId,
    assetId: input.assetId,
  });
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

  // PDFs and images use the same active-asset read-model contract.
  await supabase
    .from("floors")
    .update({ active_asset_id: assetId })
    .eq("id", floorId)
    .eq("owner_id", input.userId);
}
