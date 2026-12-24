// Expo reads app.json first and hands it here as `config`. The nightly phone
// build (eas.json profile "nightly") sets EXPO_PUBLIC_RELEASE_CHANNEL=nightly:
// it installs beside the normal app under its own name and id and turns on
// every beta feature (packages/shared/src/feature-flags.ts).
// Bluetooth (the worn tracker) is asked for in Nightly only: a store build that
// declares a Bluetooth background mode it never uses can be turned down in review.
// Store builds carry native code under the fixed runtimeVersion in app.json,
// and Expo Go refuses an update with a fixed runtime. WALKTHRU_EXPO_GO=1 at
// publish time gives the update the SDK's runtime (exposdk:58.0.0) instead, so
// it opens in Expo Go; installed store builds never take it.
// WALKTHRU_BUILD_NUMBER is the store's build number, set by the GitHub store
// build (.github/workflows/store-build.yml). Both stores refuse an upload whose
// number isn't higher than the last one.
function withBuildNumber(config) {
  const build = (process.env.WALKTHRU_BUILD_NUMBER ?? "").trim();
  if (!build) return config;
  if (!/^[1-9]\d{0,8}$/.test(build)) throw new Error(`WALKTHRU_BUILD_NUMBER "${build}" must be a whole number above 0`);
  return {
    ...config,
    ios: { ...config.ios, buildNumber: build },
    android: { ...config.android, versionCode: Number(build) },
  };
}

module.exports = ({ config: rawConfig }) => {
  const appJsonConfig = withBuildNumber(rawConfig);
  const config = process.env.WALKTHRU_EXPO_GO === "1"
    ? { ...appJsonConfig, runtimeVersion: { policy: "sdkVersion" } }
    : appJsonConfig;
  if ((process.env.EXPO_PUBLIC_RELEASE_CHANNEL ?? "").trim().toLowerCase() !== "nightly") {
    return config;
  }
  return {
    ...config,
    name: "Walkthru Nightly",
    updates: {
      ...config.updates,
      requestHeaders: { ...config.updates?.requestHeaders, "expo-channel-name": "nightly" },
    },
    slug: config.slug,
    ios: {
      ...config.ios,
      bundleIdentifier: `${config.ios.bundleIdentifier}.nightly`,
      infoPlist: {
        ...config.ios.infoPlist,
        NSBluetoothAlwaysUsageDescription: "Walkthru connects to your WT-1 tracker to place photos and notes where you stood.",
        UIBackgroundModes: [...new Set([...(config.ios.infoPlist?.UIBackgroundModes ?? []), "bluetooth-central"])],
      },
    },
    android: {
      ...config.android,
      package: `${config.android.package}.nightly`,
      permissions: [
        ...new Set([...(config.android.permissions ?? []), "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"]),
      ],
    },
  };
};
