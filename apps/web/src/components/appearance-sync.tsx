"use client";

import { useEffect } from "react";
import { applyAppearance, loadAppearance, watchAppearance } from "@/lib/appearance";

/** Keeps the mode in step after first paint (lib/appearance.ts). Draws nothing. */
export function AppearanceSync() {
  useEffect(() => {
    applyAppearance(loadAppearance());
    return watchAppearance();
  }, []);
  return null;
}
