"use client";

import { useEffect } from "react";
import { clearDeviceCache } from "@/lib/device-cache/device-cache-db";

/**
 * Rendered on the sign-in page. Reaching it means nobody is signed in on this
 * browser, so drawings kept on the device for the last account are removed
 * (a shared computer must not keep them for the next person).
 */
export function DeviceCacheReset() {
  useEffect(() => {
    void clearDeviceCache().catch(() => {});
  }, []);
  return null;
}
