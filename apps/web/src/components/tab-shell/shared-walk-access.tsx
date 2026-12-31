"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { isNewWalk } from "@/lib/desktop/new-walk-list";
import { listenToRowNotes } from "@/lib/row-notes";
import { askAccessNow, useAccessWatch, type AccessAnswer } from "@/lib/use-access-watch";
import { lockChangedHere, lockNow, rememberLockChange, useWalkthroughLock } from "@/lib/walkthrough-lock-changes";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { lockFromRow } from "@/lib/walkthrough-lock-copy";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { setWalkRenameOff } from "@/lib/walks-not-mine";
import { createClient } from "@/utils/supabase/client";
import { WalkthroughLoadFailure } from "./walkthrough-load-failure";

type Access = WalkthroughDetails["viewerAccess"];
/** Your own walk changes on another computer of yours: asked less often. */
const OWN_WALK_CHECK_MS = 5 * 60_000;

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
      .select("id,locked_at,locked_by,locked_label,archived_at")
      .eq("id", details.id)
      .is("deleted_at", null)
      .maybeSingle(),
    // Only an invite has a role that its owner can change.
    details.viewerAccess
      ? supabase.rpc("current_user_walkthrough_share_role", { p_walkthrough_id: details.id })
      : null,
  ]);
  if (walk.error) return "unknown";
  // Started here with no internet: the server doesn't have it yet.
  if (!walk.data) return isNewWalk(details.id) ? "unknown" : "ended";
  // Moved to Archive on another computer: the tab says so, as it does when it
  // was moved here. Work still waiting on this device stays, and is sent.
  if (walk.data.archived_at) {
    dispatchWalkthroughEvent("walkthrough.archived", { walkthroughId: details.id });
    return "unknown";
  }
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
 * Holds an open walk. When its owner takes the share away, the walk leaves the
 * screen; when they give it back, it returns. When they make an editor a viewer
 * (or back), lock it, or move it to Archive, the open walk follows. Your own
 * walk follows what you did to it on another computer.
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
  const own = ownerId === userId;
  const watched = isActive && Boolean(ownerId);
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
    if (!watched || own) return;
    return listenToRowNotes(createClient(), {
      scope: "walkthrough",
      id: walkthroughId,
      table: "walkthrough_shares",
      onNote: askAccessNow,
    });
  }, [own, watched, walkthroughId]);
  useEffect(
    () => (watched ? lockChangedHere.hear((id) => { if (id === walkthroughId) askAccessNow(); }) : undefined),
    [watched, walkthroughId],
  );
  const ended = useAccessWatch(check, own ? OWN_WALK_CHECK_MS : undefined);
  // Counts only until the walk's own data is read again and says otherwise.
  const access = change && change.was === viewerAccess ? change.now : viewerAccess;
  const shown = useMemo(
    () => (access === viewerAccess ? details : { ...details, viewerAccess: access }),
    [access, details, viewerAccess],
  );
  const locked = Boolean(useWalkthroughLock(walkthroughId, details.lock));
  useEffect(() => setWalkRenameOff(walkthroughId, access === "view" || locked), [access, locked, walkthroughId]);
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
