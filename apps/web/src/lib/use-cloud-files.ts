"use client";

import { useGuestSession } from "@/lib/use-guest-session";
import { useWebFeatureOn } from "@/lib/use-web-feature";

/**
 * Whether to offer OneDrive, Google Drive and live Excel. A guest on an edit
 * link has no account to connect them to, so every one of them failed.
 */
export function useCloudFilesOn(): boolean {
  const on = useWebFeatureOn("onedrive");
  const guest = useGuestSession();
  return on && !guest;
}
