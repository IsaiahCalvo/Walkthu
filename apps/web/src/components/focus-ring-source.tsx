"use client";

import { useEffect } from "react";
import { installFocusRingSource } from "@/lib/focus-ring-source";

/** Mounted once in the root layout; see lib/focus-ring-source.ts. */
export function FocusRingSource() {
  useEffect(() => {
    installFocusRingSource(window);
  }, []);
  return null;
}
