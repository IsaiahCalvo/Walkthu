import {
  isFeatureOn,
  parseReleaseChannel,
  type FeatureFlagKey,
  type ReleaseChannel,
} from "@walkthrough/shared";

export function mobileReleaseChannel(
  value = process.env.EXPO_PUBLIC_RELEASE_CHANNEL,
): ReleaseChannel {
  return parseReleaseChannel(value);
}

// Run a dev build with EXPO_PUBLIC_RELEASE_CHANNEL=nightly to try beta features.
export function isMobileFeatureOn(key: FeatureFlagKey): boolean {
  return isFeatureOn(key, {
    channel: mobileReleaseChannel(),
    env: process.env,
  });
}
