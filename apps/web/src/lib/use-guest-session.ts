"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/** The last answer, so a menu opened later starts with it. */
let lastKnown = false;

/**
 * True for an anonymous session from a guest edit link. Reads false until
 * the session is known, so guest-only hiding never flashes on for members.
 */
export function useGuestSession(): boolean {
  const [guest, setGuest] = useState(lastKnown);
  useEffect(() => {
    let live = true;
    try {
      void createClient()
        .auth.getSession()
        .then(({ data }) => {
          lastKnown = data.session?.user?.is_anonymous === true;
          if (live) setGuest(lastKnown);
        })
        .catch(() => {});
    } catch {
      // No Supabase settings (tests, a broken build): treat as a member.
    }
    return () => {
      live = false;
    };
  }, []);
  return guest;
}
