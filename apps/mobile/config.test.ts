import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { expo: config } = require("./app.json");
const configure = require("./app.config.js");
const eas = require("./eas.json");

afterEach(() => vi.unstubAllEnvs());

describe("native app identity", () => {
  it("uses an opaque 1024px iOS icon and EAS-managed production build numbers", () => {
    const icon = readFileSync(new URL(config.icon, import.meta.url));
    // PNG IHDR stores dimensions and color type at fixed offsets. Type 2 is RGB.
    expect([icon.readUInt32BE(16), icon.readUInt32BE(20), icon[25]]).toEqual([1024, 1024, 2]);
    expect(eas.cli.appVersionSource).toBe("remote");
    expect(eas.build.production.autoIncrement).toBe(true);
  });

  it("wears the app's real name, on the phone and in every permission question", () => {
    expect(config.name).toBe("Walkthru");
    const { NSMicrophoneUsageDescription, NSCameraUsageDescription, NSPhotoLibraryUsageDescription } = config.ios.infoPlist;
    for (const words of [NSMicrophoneUsageDescription, NSCameraUsageDescription, NSPhotoLibraryUsageDescription]) {
      expect(words).toMatch(/^Walkthru /);
    }
  });

  it("takes the store build number from the store build", () => {
    vi.stubEnv("WALKTHRU_BUILD_NUMBER", "1234");
    expect(configure({ config }).ios.buildNumber).toBe("1234");
    expect(configure({ config }).android.versionCode).toBe(1234);
    vi.stubEnv("WALKTHRU_BUILD_NUMBER", "1.2");
    expect(() => configure({ config })).toThrow("WALKTHRU_BUILD_NUMBER");
    vi.stubEnv("WALKTHRU_BUILD_NUMBER", "");
    expect(configure({ config }).android.versionCode).toBeUndefined();
  });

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

describe("system UI follows Appearance (SH-04, KAL-907)", () => {
  // Automatic, so Match system can read the phone's mode; the app then pins
  // system sheets, pickers and alerts to the chosen mode at run time
  // (Appearance.setColorScheme in src/appearance.tsx), dark by default.
  it("leaves the native mode to the app's Appearance setting", () => {
    expect(config.userInterfaceStyle).toBe("automatic");
    expect(config.ios.userInterfaceStyle).toBe("automatic");
    expect(config.android.userInterfaceStyle).toBe("automatic");
  });
});
