"use client";

import { useEffect } from "react";
import { installKeepOnScreen } from "@/lib/keep-on-screen";

/** Mounted once in the root layout; see lib/keep-on-screen.ts. */
export function KeepOnScreen() {
  useEffect(() => installKeepOnScreen(document.body), []);
  return null;
}
