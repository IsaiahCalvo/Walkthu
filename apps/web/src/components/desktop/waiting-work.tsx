"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { startSendingFromHome } from "@/lib/send-from-home";

/** Sends work made with no connection without its walk being opened; draws nothing (KAL-1017). */
export function WaitingWork({ userId }: { userId: string }) {
  useEffect(() => startSendingFromHome(userId), [userId]);
  return null;
}

/** Finishes the upload of a new plan whose page was closed on the way; draws nothing (KAL-1054). */
export function PlansCutShort({ userId }: { userId: string }) {
  const router = useRouter();
  useEffect(() => {
    let stop: (() => void) | null = null;
    let gone = false;
    void import("@/lib/plans-cut-short")
      .then(({ finishPlansCutShort }) => {
        if (!gone) stop = finishPlansCutShort(userId, () => router.refresh());
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      stop?.();
    };
  }, [router, userId]);
  return null;
}
