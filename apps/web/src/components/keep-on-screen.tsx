"use client";

import { useEffect } from "react";
import { installKeepOnScreen, screenEdges } from "@/lib/keep-on-screen";

/** Mounted once in the root layout; see lib/keep-on-screen.ts. */
export function KeepOnScreen() {
  useEffect(() => installKeepOnScreen({ edge: screenEdges }), []);
  return null;
}
