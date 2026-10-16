import type { ConfigContext, ExpoConfig } from "expo/config";

/** Separate cloud-built Android test application; ordinary app configuration is unchanged. */
export default ({ config }: ConfigContext): ExpoConfig => {
  if (process.env.WALKTHU_INDOOR_ANDROID_BUILD !== "1") return config as ExpoConfig;

  // A native fingerprint prevents a JS update from claiming compatibility with
  // a different camera/broker/SDK binary. This uses Expo's local build policy,
  // with a self-hosted manifest rather than an EAS update service.
  const extra = { ...config.extra };
  delete extra.eas;
  extra.walkthuIndoorAndroidBuild = true;
  extra.walkthuIndoorSelfTest = process.env.WALKTHU_INDOOR_SELF_TEST === "1";
  return {
    ...config,
    name: "Walkthu Indoor",
    slug: "walkthu-indoor",
    scheme: "walkthu-indoor",
    platforms: ["android"],
    plugins: [...(config.plugins ?? []), "./plugins/with-indoor-local-assets.cjs"],
    android: { ...config.android, package: "com.kalvoe.walkthu.indoor" },
    runtimeVersion: { policy: "fingerprint" },
    updates: {
      ...config.updates,
      enabled: true,
      url: "https://walkthu-phone-lab.vercel.app/native-android/manifest.json",
      checkAutomatically: "ON_LOAD",
      fallbackToCacheTimeout: 0,
    },
    extra,
  };
};
