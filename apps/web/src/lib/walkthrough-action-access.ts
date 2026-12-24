import "server-only";

import { WALKTHROUGH_ACCESS_UNRESOLVED } from "@/lib/server-trouble";
import { WALKTHROUGH_LOCKED } from "@/lib/walkthrough-lock-copy";
import {
  resolveWalkthroughAccess,
  type WalkthroughAccess,
  type WalkthroughAccessSupabase,
} from "@/lib/walkthrough-access";

export type WalkthroughActionPermission = "read" | "write" | "manage";

export async function authorizeWalkthroughAction(input: {
  supabase: WalkthroughAccessSupabase;
  userId: string;
  walkthroughId: string;
  permission: WalkthroughActionPermission;
  /**
   * Fail when the check itself couldn't run, instead of answering "no
   * access": a save kept offline takes "no" as final (server-trouble.ts).
   */
  failOnTrouble?: boolean;
  /** Finishing what was already running when the lock came (a recording). */
  allowLocked?: boolean;
}): Promise<WalkthroughAccess | null> {
  if (!input.walkthroughId || !input.userId) return null;

  let access: WalkthroughAccess | null;
  try {
    access = await resolveWalkthroughAccess({
      supabase: input.supabase,
      walkthroughId: input.walkthroughId,
    });
  } catch (error) {
    if (input.failOnTrouble && error instanceof Error && error.message === WALKTHROUGH_ACCESS_UNRESOLVED) {
      throw error;
    }
    return null;
  }

  if (!access || access.actorId !== input.userId) return null;

  const allowed =
    input.permission === "read"
      ? access.canRead
      : input.permission === "write"
        ? access.canWrite
        : access.canManage;

  // Failing, not answering "no access": a change waiting on the device takes
  // "no" as final and lets go of it; this way it waits for the unlock.
  if (allowed && access.lock && input.permission === "write" && !input.allowLocked) {
    throw new Error(WALKTHROUGH_LOCKED);
  }

  return allowed ? access : null;
}
