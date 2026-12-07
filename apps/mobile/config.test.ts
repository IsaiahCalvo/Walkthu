import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { expo: config } = require("./app.json");
const configure = require("./app.config.js");

afterEach(() => vi.unstubAllEnvs());

describe("native app identity", () => {
  it("keeps camera and microphone available when the library picker is installed", () => {
    // Expo's image picker blocks these permissions app-wide when set to false.
    const [, picker] = config.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === "expo-image-picker");
    expect(picker.cameraPermission).toBe(config.ios.infoPlist.NSCameraUsageDescription);
    expect(picker.microphonePermission).toBe(config.ios.infoPlist.NSMicrophoneUsageDescription);
  });

  it.each([
    ["production", "com.kalvoe.walkthrough"],
    ["nightly", "com.kalvoe.walkthrough.nightly"],
  ])("matches iOS and Android in %s", (channel, bundleId) => {
    vi.stubEnv("EXPO_PUBLIC_RELEASE_CHANNEL", channel);
    const result = configure({ config });
    expect(result.android.package).toBe(bundleId);
    expect(result.ios.bundleIdentifier).toBe(bundleId);
    expect(result.ios.infoPlist.UIBackgroundModes.filter((mode: string) => mode === "audio")).toEqual(["audio"]);
    expect(result.orientation).toBe("default");
    expect(result.ios.supportsTablet).toBe(true);
    expect(result.ios.usesAppleSignIn).toBe(true);
    expect(result.ios.associatedDomains).toContain("applinks:walkthru.kalvoe.com");
    expect(result.scheme).toBe("walkthrough");
    expect(result.android.adaptiveIcon.foregroundImage).not.toBe(result.icon);
  });
});
