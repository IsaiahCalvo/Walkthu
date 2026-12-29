"use client";

import { useEffect } from "react";
import { clearDeviceCache } from "@/lib/device-cache/device-cache-db";
import { pageThumbStore } from "@/vendor/survey-viewer/src/services/pageThumbStore.js";

/** Home's lists as last seen, by account: document names, emails and all. */
const KEPT_LISTS = ["walkthru.home.data.v1:", "walkthru.home.projects.v1:"];

function forgetKeptLists() {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (KEPT_LISTS.some((kept) => key.startsWith(kept))) window.localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: nothing kept.
  }
}

/**
 * Rendered on the sign-in page. Reaching it means nobody is signed in on this
 * browser, however they left (Sign out, a deleted account, a sign-in that ran
 * out), so what the device kept for the last account is removed (a shared
 * computer must not keep it for the next person).
 */
export function DeviceCacheReset() {
  useEffect(() => {
    forgetKeptLists();
    void clearDeviceCache().catch(() => {});
    void pageThumbStore().clear().catch(() => {});
  }, []);
  return null;
}
