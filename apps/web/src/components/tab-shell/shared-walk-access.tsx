"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { listenToRowNotes } from "@/lib/row-notes";
import { askAccessNow, useAccessWatch, type AccessAnswer } from "@/lib/use-access-watch";
import { lockNow, rememberLockChange } from "@/lib/walkthrough-lock-changes";
import { lockFromRow } from "@/lib/walkthrough-lock-copy";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/client";
import { WalkthroughLoadFailure } from "./walkthrough-load-failure";

type Access = WalkthroughDetails["viewerAccess"];
type Change = { was: Access; now: Access };

async function checkWalkAccess(
  details: WalkthroughDetails,
  userId: string,
  onAccess: (now: Access) => void,
): Promise<AccessAnswer> {
  const supabase = createClient();
  // Signed out here, the database shows no walk at all: that is not a share
  // being taken away.
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user.id !== userId) return "unknown";
  const [walk, role] = await Promise.all([
    supabase
      .from("walkthroughs")
      .select("id,locked_at,locked_by,locked_label")
      .eq("id", details.id)
      .is("deleted_at", null)
      .maybeSingle(),
    // Only an invite has a role that its owner can change.
    details.viewerAccess
      ? supabase.rpc("current_user_walkthrough_share_role", { p_walkthrough_id: details.id })
      : null,
  ]);
  if (walk.error) return "unknown";
  if (!walk.data) return "ended";
  const lock = lockFromRow(walk.data);
  if ((lockNow(details.id, details.lock)?.lockedAt ?? null) !== (lock?.lockedAt ?? null)) {
    rememberLockChange(details.id, details.lock, lock);
  }
  if (role && !role.error) {
    if (role.data === "editor") onAccess("edit");
    if (role.data === "viewer") onAccess("view");
  }
  return "open";
}

/**
 * Holds an open walk that belongs to someone else. When they take the share
 * away, the walk leaves the screen; when they give it back, it returns. When
 * they make an editor a viewer (or back), or lock it, the open walk follows.
 */
export function SharedWalkAccess({
  details,
  userId,
  isActive,
  children,
}: {
  details: WalkthroughDetails;
  userId: string;
  isActive: boolean;
  children: (details: WalkthroughDetails) => ReactNode;
}) {
  const { id: walkthroughId, owner_id: ownerId, viewerAccess } = details;
  const watched = isActive && Boolean(ownerId) && ownerId !== userId;
  const [change, setChange] = useState<Change | null>(null);
  const check = useMemo(
    () =>
      watched
        ? () =>
            checkWalkAccess(details, userId, (now) =>
              setChange((held) =>
                held?.was === details.viewerAccess && held?.now === now ? held : { was: details.viewerAccess, now },
              ),
            )
        : null,
    [watched, details, userId],
  );
  // The owner's change is told at once; the watch's own round covers a lost note.
  useEffect(() => {
    if (!watched) return;
    return listenToRowNotes(createClient(), {
      scope: "walkthrough",
      id: walkthroughId,
      table: "walkthrough_shares",
      onNote: askAccessNow,
    });
  }, [watched, walkthroughId]);
  const ended = useAccessWatch(check);
  // Counts only until the walk's own data is read again and says otherwise.
  const access = change && change.was === viewerAccess ? change.now : viewerAccess;
  const shown = useMemo(
    () => (access === viewerAccess ? details : { ...details, viewerAccess: access }),
    [access, details, viewerAccess],
  );
  if (ended) {
    return (
      <WalkthroughLoadFailure
        title="Walkthrough not found"
        message="It may have been deleted, or you may not have access."
        homeLink
      />
    );
  }
  return children(shown);
}
