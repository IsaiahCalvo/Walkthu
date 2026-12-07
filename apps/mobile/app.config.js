// Expo reads app.json first and hands it here as `config`. The nightly phone
// build (eas.json profile "nightly") sets EXPO_PUBLIC_RELEASE_CHANNEL=nightly:
// it installs beside the normal app under its own name and id and turns on
// every beta feature (packages/shared/src/feature-flags.ts).
// Bluetooth (the worn tracker) is asked for in Nightly only: a store build that
// declares a Bluetooth background mode it never uses can be turned down in review.
module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_APPLE_SIGN_IN_ENABLED === "true") {
    config = {
      ...config,
      ios: { ...config.ios, usesAppleSignIn: true },
      plugins: [...(config.plugins ?? []), "expo-apple-authentication"],
    };
  }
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
