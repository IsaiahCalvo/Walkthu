import assert from "node:assert/strict";
import test from "node:test";
import { androidProblems, iosProblems } from "./check-store-build.mjs";

const manifest = (extra = "", sdk = 36) => `<manifest xmlns:android="http://schemas.android.com/apk/res/android" android:versionCode="7" package="com.kalvoe.walkthrough">
  <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="${sdk}"/>
  <uses-permission android:name="android.permission.CAMERA"/>
  <uses-permission android:name="com.kalvoe.walkthrough.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"/>
  ${extra}
</manifest>`;

const info = {
  CFBundleIdentifier: "com.kalvoe.walkthrough",
  CFBundleVersion: "7",
  DTPlatformVersion: "26.2",
  NSCameraUsageDescription: "Walkthru takes photos.",
  NSMicrophoneUsageDescription: "Walkthru records.",
  NSPhotoLibraryUsageDescription: "Walkthru lets you pick photos.",
  UIBackgroundModes: ["audio"],
  ITSAppUsesNonExemptEncryption: false,
};

test("a good Android bundle passes", () => {
  assert.deepEqual(androidProblems(manifest()), []);
});

test("an Android bundle with a permission the app never uses, or an old target, does not", () => {
  const [permission] = androidProblems(manifest('<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"/>'));
  assert.match(permission, /SYSTEM_ALERT_WINDOW/);
  assert.match(androidProblems(manifest("", 35))[0], /targets Android 35/);
  assert.match(androidProblems(manifest().replace('package="com.kalvoe.walkthrough"', 'package="com.kalvoe.walkthrough.nightly"'))[0], /nightly/);
});

test("a good iPhone build passes", () => {
  assert.deepEqual(iosProblems(info), []);
});

test("an iPhone build with an old kit, a stock permission line or Bluetooth does not", () => {
  assert.match(iosProblems({ ...info, DTPlatformVersion: "18.5" })[0], /iOS 18.5 kit/);
  assert.match(iosProblems({ ...info, NSCameraUsageDescription: "Allow $(PRODUCT_NAME) to access your camera" })[0], /NSCamera/);
  assert.match(iosProblems({ ...info, UIBackgroundModes: ["audio", "bluetooth-central"] })[0], /bluetooth-central/);
});
