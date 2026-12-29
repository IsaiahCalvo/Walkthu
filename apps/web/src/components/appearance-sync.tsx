"use client";

import { useEffect } from "react";
import { applyAppearance, loadAppearance, watchAppearance } from "@/lib/appearance";
import { tellNativeShellAppearance } from "@/lib/native-shell-window";

/**
 * Keeps the mode in step after first paint (lib/appearance.ts), and in the
 * phone app the phone's own clock with it. Draws nothing.
 */
export function AppearanceSync() {
  useEffect(() => {
    applyAppearance(loadAppearance());
    tellNativeShellAppearance(loadAppearance());
    return watchAppearance((appearance) => tellNativeShellAppearance(appearance));
  }, []);
  return null;
}
