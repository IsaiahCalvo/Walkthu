import {
  canUseNightly,
  isFeatureOn,
  parseReleaseChannel,
  type FeatureFlagKey,
  type ReleaseChannel,
} from "@walkthrough/shared";

// NEXT_PUBLIC_ so server and browser read the same value; Next inlines it at
// build time, which is what makes the nightly copy a separate build.
export function webReleaseChannel(): ReleaseChannel {
  return parseReleaseChannel(process.env.NEXT_PUBLIC_RELEASE_CHANNEL);
}

export const NIGHTLY_NAME = "Walkthru Nightly";
// White words on it read at 5.7:1 (#696).
export const NIGHTLY_COLOR = "#7c3aed";

export function nightlyTitle(title: string): string {
  const t = title.trim();
  if (t.includes(NIGHTLY_NAME)) return t;
  if (/\bWalkthru\b/.test(t)) return t.replace(/\bWalkthru\b/, NIGHTLY_NAME);
  return t ? `${t} · ${NIGHTLY_NAME}` : NIGHTLY_NAME;
}

function readOverride(key: FeatureFlagKey): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(`walkthrough.flag.${key}`);
    if (value === "1") return true;
    if (value === "0") return false;
  } catch {
    // Storage can be blocked (private mode); the flag then follows the build.
  }
  return null;
}

export function isWebFeatureOn(key: FeatureFlagKey): boolean {
  return isFeatureOn(key, {
    channel: webReleaseChannel(),
    env: process.env,
    testBuild: process.env.NODE_ENV !== "production",
    override: readOverride(key),
  });
}

/**
 * Whether the Nightly copy shows its tester gate instead of the app. Signed-out
 * pages still render. A guest-link session has no email and reaches only the
 * one walkthrough a tester shared with it, so it is let through.
 */
export function isBlockedFromNightly(
  user: { email?: string | null; accountPlan?: string | null; isGuest?: boolean } | null,
  env: Record<string, string | undefined>,
  channel: ReleaseChannel = webReleaseChannel(),
): boolean {
  if (channel !== "nightly" || user === null || user.isGuest) return false;
  return !canUseNightly(user, env);
}
