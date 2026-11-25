"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import { createClient } from "@/utils/supabase/server";

export type RenameWalkthroughResult =
  { ok: true; updatedAt: string } | { ok: false; reason: string };

export type DeleteWalkthroughsResult =
  { ok: true; deleted: number } | { ok: false; reason: string };

export async function renameWalkthroughAction(input: {
  walkthroughId: string;
  name: string;
}): Promise<RenameWalkthroughResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const trimmed = input.name.trim();

  if (!trimmed) return { ok: false, reason: "Name cannot be blank." };
  if (trimmed.length > 200) {
    return { ok: false, reason: "Name is too long (max 200 chars)." };
  }
  if (/[\x00-\x1f]/.test(trimmed)) {
    return { ok: false, reason: "Name contains invalid characters." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };

  const { data, error } = await supabase
    .from("walkthroughs")
    .update({ name: trimmed })
    .eq("id", access.walkthroughId)
    .select("updated_at")
    .single();
  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Save failed." };
  }

  revalidatePath("/");
  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true, updatedAt: data.updated_at };
}

export async function deleteWalkthroughsAction(
  ids: string[],
): Promise<DeleteWalkthroughsResult> {
  const user = await requireUser();
  const supabase = await createClient();
  if (!Array.isArray(ids) || ids.length === 0) {
    return { ok: true, deleted: 0 };
  }

  const walkthroughIds = [...new Set(ids)];
  if (walkthroughIds.length > 100 || walkthroughIds.some((id) => !isUuid(id))) {
    return { ok: false, reason: "Walkthrough deletion request is invalid." };
  }

  // Resolve canonical personal-owner or active organization owner/admin
  // access before entering the trusted scheduling boundary. The RPC repeats
  // the same check under row/advisory locks.
  const access = await Promise.all(
    walkthroughIds.map((walkthroughId) =>
      authorizeWalkthroughAction({
        supabase,
        userId: user.id,
        walkthroughId,
        permission: "manage",
      }),
    ),
  );
  if (access.some((entry) => !entry)) {
    return { ok: false, reason: WALKTHROUGH_DELETE_NOT_ALLOWED };
  }

  // User-visible deletion is immediate, but hard cascade is intentionally
  // deferred. The RPC atomically soft-deletes, captures durable Storage owner
  // evidence, and cancels unclaimed reservations. A leased cleanup worker
  // purges bytes and cascades rows only after the capability grace.
  let scheduled: unknown;
  try {
    const admin = createSupabaseAdminClient();
    const result = await admin.rpc("schedule_walkthrough_deletions", {
      p_walkthrough_ids: walkthroughIds,
      p_actor_id: user.id,
    });
    if (result.error) throw result.error;
    scheduled = result.data;
  } catch {
    return {
      ok: false,
      reason: "Walkthrough deletion could not be scheduled.",
    };
  }

  const scheduledIds = (Array.isArray(scheduled) ? scheduled : [])
    .map((row) =>
      row && typeof row === "object" && "scheduled_walkthrough_id" in row
        ? (row as { scheduled_walkthrough_id?: unknown })
            .scheduled_walkthrough_id
        : null,
    )
    .filter((id): id is string => typeof id === "string");
  if (
    scheduledIds.length !== walkthroughIds.length ||
    walkthroughIds.some((id) => !scheduledIds.includes(id))
  ) {
    return {
      ok: false,
      reason: "Walkthrough deletion could not be scheduled.",
    };
  }

  revalidatePath("/");
  return { ok: true, deleted: scheduledIds.length };
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
