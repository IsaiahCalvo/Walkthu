"use client";

import { useEffect } from "react";
import { installTooltipHost } from "@/lib/tooltip-host";

/** Starts the app's one tooltip. Renders nothing. */
export function TooltipHost() {
  useEffect(() => installTooltipHost(window), []);
  return null;
}
