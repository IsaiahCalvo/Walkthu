import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import type { ReleaseChannel } from "@walkthrough/shared";

const STABLE_WEB = "https://walkthru.kalvoe.com";
const NIGHTLY_WEB = "https://walkthru-nightly.kalvoe.com";

/**
 * The web app the phone shows. A Nightly phone shows Walkthru Nightly, so
 * the web screens carry the same beta features as the phone around them.
 * A build pointed at another address (a local server) keeps it.
 */
export function webShellAppUrl(
  appUrl: string = mobileAppUrl(),
  channel: ReleaseChannel = mobileReleaseChannel(),
): string {
  if (channel === "nightly" && appUrl.replace(/\/+$/, "") === STABLE_WEB) return NIGHTLY_WEB;
  return appUrl;
}
