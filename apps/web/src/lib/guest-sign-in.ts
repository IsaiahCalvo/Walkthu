"use client";

import { useEffect, useState } from "react";
import { getPublicSupabaseEnv } from "@/lib/env";

/**
 * True when the sign-in service takes no guests without an account, so a
 * guest link needs one (#831). False while unknown: a failed answer changes
 * nothing on screen, and the join itself still says what is wrong.
 */
export function useGuestNeedsAccount(enabled = true): boolean {
  const [needsAccount, setNeedsAccount] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    void (async () => {
      try {
        const { url, publishableKey } = getPublicSupabaseEnv("guest sign-in");
        const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: publishableKey } });
        const settings = (await response.json()) as { external?: { anonymous_users?: unknown } };
        if (live) setNeedsAccount(settings.external?.anonymous_users === false);
      } catch { /* Unknown. */ }
    })();
    return () => {
      live = false;
    };
  }, [enabled]);
  return needsAccount;
}
