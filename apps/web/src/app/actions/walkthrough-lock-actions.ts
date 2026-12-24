"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { dbErrorReason } from "@/lib/db-error-reason";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { LOCK_COLUMNS } from "@/lib/walkthrough-lock-columns";
import { LOCK_OWNER_ONLY, lockFromRow, type WalkthroughLock } from "@/lib/walkthrough-lock-copy";
import { createClient } from "@/utils/supabase/server";

export type SetWalkthroughLockResult =
  | { ok: true; lock: WalkthroughLock | null }
  | { ok: false; reason: string };

/**
 * Locks a document for everyone, or unlocks it (KAL-1001). Its owner only;
 * the database checks that again, sets who and when, and refuses every other
 * change while it is locked.
 */
export async function setWalkthroughLockAction(input: {
  walkthroughId: string;
  locked: boolean;
  label?: string | null;
}): Promise<SetWalkthroughLockResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
    failOnTrouble: true,
    allowLocked: true,
  });
  if (!access) return { ok: false, reason: "Document not found." };
  if (access.ownerId !== user.id) return { ok: false, reason: LOCK_OWNER_ONLY };

  const label = typeof input.label === "string" ? input.label.trim().slice(0, 120) : "";
  const { data, error } = await supabase
    .from("walkthroughs")
    .update(input.locked
      ? { locked_at: new Date().toISOString(), locked_by: user.id, locked_label: label || null }
      : { locked_at: null, locked_by: null, locked_label: null })
    .eq("id", access.walkthroughId)
    .select(LOCK_COLUMNS)
    .maybeSingle();
  if (error || !data) {
    return { ok: false, reason: dbErrorReason(error, "The server didn’t save it. Try again.") };
  }
  revalidatePath("/");
  return { ok: true, lock: lockFromRow(data) };
}
