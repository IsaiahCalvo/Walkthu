import {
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

export const NIGHTLY_NAME = "Walkthrough Nightly";
export const NIGHTLY_COLOR = "#8b5cf6";

export function nightlyTitle(title: string): string {
  const t = title.trim();
  if (t.includes(NIGHTLY_NAME)) return t;
  if (/\bWalkthrough\b/.test(t)) return t.replace(/\bWalkthrough\b/, NIGHTLY_NAME);
  return t ? `${t} · ${NIGHTLY_NAME}` : NIGHTLY_NAME;
}

// Share viewer and invite-accept are reachable while signed in, including
// for people who are not on the tester list. The root layout reads this
// against the path stamped by proxy so those URLs keep rendering.
export function isNightlyPublicPath(pathname: string): boolean {
  return (
    pathname === "/shared" ||
    pathname.startsWith("/shared/") ||
    pathname === "/invites" ||
    pathname.startsWith("/invites/")
  );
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
