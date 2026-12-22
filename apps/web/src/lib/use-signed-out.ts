"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/** Another tab may be writing a new session: look again before saying so. */
const CONFIRM_MS = 1_000;

/**
 * True once this page's sign-in has ended while it stays open: the account
 * service refused to renew it, or another tab signed out (#1075). A stall or
 * no connection is not a sign-out; the client keeps the session for those.
 */
export function useSignedOut(enabled: boolean): boolean {
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;
    const { auth } = createClient();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const confirm = async () => {
      const { data } = await auth.getSession();
      if (!stopped) setSignedOut(!data.session);
    };
    const { data } = auth.onAuthStateChange((event, session) => {
      clearTimeout(timer);
      if (event === "SIGNED_OUT") timer = setTimeout(() => void confirm().catch(() => {}), CONFIRM_MS);
      else if (session) setSignedOut(false);
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, [enabled]);

  return enabled && signedOut;
}
