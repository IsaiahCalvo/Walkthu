"use client";

import { useEffect, useState } from "react";
import { setDefaultLinkExpiry, type UserPreferences } from "@/lib/user-preferences";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";

export function useTabShellPreferences(initialPreferences: UserPreferences) {
  const [preferences, setPreferences] = useState(initialPreferences);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPreferences(initialPreferences);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialPreferences]);

  useEffect(() => {
    return addWalkthroughEventListener(
      "walkthrough.preferences.updated",
      (event) => {
        if (!event.detail?.preferences) return;
        setPreferences(event.detail.preferences);
      },
    );
  }, []);

  // A new guest link starts from the account's own choice.
  useEffect(() => setDefaultLinkExpiry(preferences.shareExpiry), [preferences.shareExpiry]);

  return preferences;
}
