"use client";

import { useState } from "react";
import type { FeatureFlagKey } from "@walkthrough/shared";
import { isWebFeatureOn } from "@/lib/release-channel";

/**
 * A Nightly flag for rendering. The app renders in the browser only
 * (createRoot, no server HTML), so the flag is read on the first render. A
 * flag that turned on a frame later made its controls pop in and shove the
 * rest: the phone tool row pushed the page down 48px, OneDrive pushed Upload
 * aside.
 */
export function useWebFeatureOn(key: FeatureFlagKey): boolean {
  const [on] = useState(() => isWebFeatureOn(key));
  return on;
}
