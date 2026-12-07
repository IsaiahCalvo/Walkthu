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
module.exports = ({ config: appJsonConfig }) => {
  const config = process.env.WALKTHRU_EXPO_GO === "1"
    ? { ...appJsonConfig, runtimeVersion: { policy: "sdkVersion" } }
    : appJsonConfig;
  if ((process.env.EXPO_PUBLIC_RELEASE_CHANNEL ?? "").trim().toLowerCase() !== "nightly") {
    return config;
  }
  return {
    ...config,
    name: "Walkthrough Nightly",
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
        NSBluetoothAlwaysUsageDescription: "Walkthrough connects to your WT-1 tracker to place photos and notes where you stood.",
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
