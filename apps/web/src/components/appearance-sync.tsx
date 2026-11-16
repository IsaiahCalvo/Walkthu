"use client";

import { useEffect } from "react";
import { applyAppearance, isAppearanceOn, loadAppearance, watchAppearance } from "@/lib/appearance";

/** Keeps the mode in step after first paint (lib/appearance.ts). Draws nothing. */
export function AppearanceSync() {
  useEffect(() => {
    if (!isAppearanceOn()) return;
    applyAppearance(loadAppearance());
    return watchAppearance();
  }, []);
  return null;
}
