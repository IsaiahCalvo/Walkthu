"use client";

import { useLayoutEffect } from "react";
import { markFrameReady } from "@/lib/boot-frame";

/**
 * Rendered with the app's own frame: in the same paint that frame first
 * shows, index.html's stand-in frame goes (#954). Renders nothing.
 */
export function FrameReady() {
  useLayoutEffect(() => {
    markFrameReady();
  }, []);
  return null;
}
