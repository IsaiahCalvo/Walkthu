"use client";

import { useEffect, useState } from "react";
import type { UserPreferences } from "@/lib/user-preferences";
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

  return preferences;
}
