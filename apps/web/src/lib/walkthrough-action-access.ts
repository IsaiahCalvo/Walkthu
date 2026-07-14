import "server-only";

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
}): Promise<WalkthroughAccess | null> {
  if (!input.walkthroughId || !input.userId) return null;

  let access: WalkthroughAccess | null;
  try {
    access = await resolveWalkthroughAccess({
      supabase: input.supabase,
      walkthroughId: input.walkthroughId,
    });
  } catch {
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
