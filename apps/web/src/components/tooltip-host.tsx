"use client";

import { installMenuGlide } from "@/lib/menu-glide";
import { installRailFlyoutExit } from "@/lib/rail-flyout-exit";
import { useEffect } from "react";
import { installTooltipHost } from "@/lib/tooltip-host";

/** Starts the app's one tooltip. Renders nothing. */
export function TooltipHost() {
  useEffect(() => installTooltipHost(window), []);
  // The menus' one hover strip (lib/menu-glide.ts), installed with the tips.
  useEffect(() => installMenuGlide(document), []);
  // The rails' cards fade out as they go (lib/rail-flyout-exit.ts).
  useEffect(() => installRailFlyoutExit(document), []);
  return null;
}
