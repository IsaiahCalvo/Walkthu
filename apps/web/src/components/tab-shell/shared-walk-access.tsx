"use client";

import { useMemo, type ReactNode } from "react";
import { useAccessWatch, type AccessAnswer } from "@/lib/use-access-watch";
import { createClient } from "@/utils/supabase/client";
import { WalkthroughLoadFailure } from "./walkthrough-load-failure";

async function checkWalkAccess(walkthroughId: string, userId: string): Promise<AccessAnswer> {
  const supabase = createClient();
  // Signed out here, the database shows no walk at all: that is not a share
  // being taken away.
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user.id !== userId) return "unknown";
  const { data, error } = await supabase
    .from("walkthroughs")
    .select("id")
    .eq("id", walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return "unknown";
  return data ? "open" : "ended";
}

/**
 * Holds an open walk that belongs to someone else. When they take the share
 * away, the walk leaves the screen; when they give it back, it returns.
 */
export function SharedWalkAccess({
  walkthroughId,
  ownerId,
  userId,
  isActive,
  children,
}: {
  walkthroughId: string;
  ownerId: string | undefined;
  userId: string;
  isActive: boolean;
  children: ReactNode;
}) {
  const watched = isActive && Boolean(ownerId) && ownerId !== userId;
  const check = useMemo(
    () => (watched ? () => checkWalkAccess(walkthroughId, userId) : null),
    [watched, walkthroughId, userId],
  );
  if (useAccessWatch(check)) {
    return (
      <WalkthroughLoadFailure
        title="Walkthrough not found"
        message="It may have been deleted, or you may not have access."
        homeLink
      />
    );
  }
  return children;
}
