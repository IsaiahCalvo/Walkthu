// Expo reads app.json first and hands it here as `config`. The nightly phone
// build (eas.json profile "nightly") sets EXPO_PUBLIC_RELEASE_CHANNEL=nightly:
// it installs beside the normal app under its own name and id and turns on
// every beta feature (packages/shared/src/feature-flags.ts).
module.exports = ({ config }) => {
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
    },
    android: {
      ...config.android,
      package: `${config.android.package}.nightly`,
    },
  };
};
