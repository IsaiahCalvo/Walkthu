import "server-only";

import { WALKTHROUGH_ACCESS_UNRESOLVED } from "@/lib/server-trouble";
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

  return allowed ? access : null;
}
