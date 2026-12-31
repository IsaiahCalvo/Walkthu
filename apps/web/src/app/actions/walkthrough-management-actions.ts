"use server";

import { dbErrorReason } from "@/lib/db-error-reason";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  findWalkthroughsAlreadyDeletedBy,
  type AlreadyDeletedClient,
} from "@/lib/walkthrough-already-deleted";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import { LOCKED_NO_DELETE, LOCKED_NO_RENAME, VIEW_ONLY, isLockedError } from "@/lib/walkthrough-lock-copy";
import { createClient } from "@/utils/supabase/server";

export type RenameWalkthroughResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string; currentName?: string };

export type DeleteWalkthroughsResult =
  | { ok: true; deleted: number; alreadyDeleted?: string[] }
  | { ok: false; reason: string };

export async function renameWalkthroughAction(input: {
  walkthroughId: string;
  name: string;
  /**
   * The name the screen showed. When given, the rename saves only if the walk
   * still has it, so a stale tab can't silently undo a rename made elsewhere
   * (tester report #514).
   */
  expectedName?: string;
}): Promise<RenameWalkthroughResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const trimmed = input.name.trim();

  if (!trimmed) return { ok: false, reason: "Name cannot be blank." };
  if (trimmed.length > 200) {
    return { ok: false, reason: "Name is too long (max 200 chars)." };
  }
  // eslint-disable-next-line no-control-regex -- control characters are matched on purpose.
  if (/[\x00-\x1f]/.test(trimmed)) {
    return { ok: false, reason: "Name contains invalid characters." };
  }

  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "read",
  });
  if (!access) return { ok: false, reason: "Walkthrough not found." };
  if (!access.canWrite) return { ok: false, reason: VIEW_ONLY };
  if (access.lock) return { ok: false, reason: LOCKED_NO_RENAME };

  const expectedName = typeof input.expectedName === "string" ? input.expectedName : null;
  let update = supabase
    .from("walkthroughs")
    .update({ name: trimmed })
    .eq("id", access.walkthroughId);
  if (expectedName !== null) update = update.eq("name", expectedName);
  const { data, error } = await update.select("updated_at").maybeSingle();
  if (isLockedError(error)) return { ok: false, reason: LOCKED_NO_RENAME };
  if (error) {
    return { ok: false, reason: dbErrorReason(error, "Couldn’t save the walkthrough. Try again.") };
  }
  if (!data) {
    if (expectedName === null) return { ok: false, reason: "Save failed." };
    const { data: current } = await supabase
      .from("walkthroughs")
      .select("name")
      .eq("id", access.walkthroughId)
      .maybeSingle();
    const currentName = typeof current?.name === "string" ? current.name : undefined;
    return {
      ok: false,
      currentName,
      reason: currentName
        ? `This walk was renamed to \u201c${currentName}\u201d somewhere else, so your rename wasn\u2019t saved. Rename it again if you still want to.`
        : "This walk changed somewhere else, so your rename wasn\u2019t saved. Try again.",
    };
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
        failOnTrouble: true,
      }),
    ),
  ).catch(() => null);
  // Not "not allowed": the desktop app takes that as final (KAL-997).
  if (!access) return { ok: false, reason: "Walkthrough deletion could not be scheduled." };
  if (access.some((entry) => entry?.lock)) return { ok: false, reason: LOCKED_NO_DELETE };
  // A walkthrough that is already deleted no longer passes the access check.
  // When this person could have deleted it, a second Delete (a reload while
  // the first one was still running, a second tab) is done, not "not
  // allowed" (Muse, 2026-11-25).
  const deniedIds = walkthroughIds.filter((_, index) => !access[index]);
  let alreadyDeleted = new Set<string>();
  let ownOnly = new Set<string>();
  if (deniedIds.length > 0) {
    try {
      alreadyDeleted = await findWalkthroughsAlreadyDeletedBy({
        admin: trustedClient(),
        actorId: user.id,
        walkthroughIds: deniedIds,
      });
    } catch {
      alreadyDeleted = new Set();
    }
    // A company's plain member may take back what they made and nobody has
    // opened: half an import, a copy that went wrong. The database decides.
    const { data: own } = await supabase.from("walkthroughs").select("id")
      .in("id", deniedIds).eq("owner_id", user.id).is("deleted_at", null);
    ownOnly = new Set((own ?? []).map(({ id }) => id));
    if (deniedIds.some((id) => !alreadyDeleted.has(id) && !ownOnly.has(id))) {
      return { ok: false, reason: WALKTHROUGH_DELETE_NOT_ALLOWED };
    }
  }
  const toSchedule = walkthroughIds.filter((id) => !alreadyDeleted.has(id));
  const alreadyDeletedIds = [...alreadyDeleted];
  if (toSchedule.length === 0) {
    revalidatePath("/");
    return { ok: true, deleted: alreadyDeletedIds.length, alreadyDeleted: alreadyDeletedIds };
  }

  // User-visible deletion is immediate, but hard cascade is intentionally
  // deferred. The RPC atomically soft-deletes, captures durable Storage owner
  // evidence, and cancels unclaimed reservations. A leased cleanup worker
  // purges bytes and cascades rows only after the capability grace.
  let scheduled: unknown;
  try {
    const admin = createSupabaseAdminClient();
    const result = await admin.rpc("schedule_walkthrough_deletions", {
      p_walkthrough_ids: toSchedule,
      p_actor_id: user.id,
    });
    if (result.error) throw result.error;
    scheduled = result.data;
  } catch (error) {
    // The first Delete may have finished while this one waited on its lock;
    // the RPC then refuses rows that are already gone. That is done too.
    const finished = await findWalkthroughsAlreadyDeletedBy({
      admin: trustedClient(),
      actorId: user.id,
      walkthroughIds: toSchedule,
    }).catch(() => new Set<string>());
    if (toSchedule.every((id) => finished.has(id))) {
      revalidatePath("/");
      return {
        ok: true,
        deleted: walkthroughIds.length,
        alreadyDeleted: walkthroughIds,
      };
    }
    const refused = (error as { code?: string } | null)?.code === "42501" && toSchedule.some((id) => ownOnly.has(id));
    return {
      ok: false,
      reason: refused ? WALKTHROUGH_DELETE_NOT_ALLOWED : "Walkthrough deletion could not be scheduled.",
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
    scheduledIds.length !== toSchedule.length ||
    toSchedule.some((id) => !scheduledIds.includes(id))
  ) {
    return {
      ok: false,
      reason: "Walkthrough deletion could not be scheduled.",
    };
  }

  revalidatePath("/");
  return alreadyDeletedIds.length > 0
    ? {
        ok: true,
        deleted: scheduledIds.length + alreadyDeletedIds.length,
        alreadyDeleted: alreadyDeletedIds,
      }
    : { ok: true, deleted: scheduledIds.length };
}

// The trusted client's full typing is too deep for the small read the
// already-deleted check makes; it only needs from().select() filters.
function trustedClient(): AlreadyDeletedClient {
  return createSupabaseAdminClient() as unknown as AlreadyDeletedClient;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
