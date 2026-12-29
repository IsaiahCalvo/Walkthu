"use client";

import { useEffect } from "react";
import { startSendingFromHome } from "@/lib/send-from-home";

/** Sends work made with no connection without its walk being opened; draws nothing (KAL-1017). */
export function WaitingWork({ userId }: { userId: string }) {
  useEffect(() => startSendingFromHome(userId), [userId]);
  return null;
}
