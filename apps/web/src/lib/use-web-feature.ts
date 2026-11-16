"use client";

import { useEffect, useState } from "react";
import type { FeatureFlagKey } from "@walkthrough/shared";
import { isWebFeatureOn } from "@/lib/release-channel";

/**
 * A Nightly flag for rendering. It reads false on the server and on the
 * first client render, then the real value, so hydration matches.
 */
export function useWebFeatureOn(key: FeatureFlagKey): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setOn(isWebFeatureOn(key)));
  }, [key]);
  return on;
}
