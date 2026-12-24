#!/usr/bin/env node
// Checks a store build before anyone uploads it (.github/workflows/store-build.yml):
// the right app, a system version the store takes, words for every permission,
// nothing the app never uses, and the plan page inside.
//
//   node scripts/check-store-build.mjs android <manifest.xml> <app-release.aab>
//   node scripts/check-store-build.mjs ios <Info.plist as JSON> <Walkthru.app>
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_ID = "com.kalvoe.walkthrough";
// Google Play takes new apps from this Android version up (Aug 31, 2026), and
// Apple takes builds made with this iOS kit up (Apr 28, 2026).
const MIN_TARGET_SDK = 36;
const MIN_IOS_SDK = 26;
const ANDROID_PERMISSIONS = new Set([
  "INTERNET",
  "ACCESS_NETWORK_STATE",
  // From the package that tells the app it is offline. It asks nobody anything.
  "ACCESS_WIFI_STATE",
  "CAMERA",
  "RECORD_AUDIO",
  "MODIFY_AUDIO_SETTINGS",
  "POST_NOTIFICATIONS",
  "FOREGROUND_SERVICE",
  "FOREGROUND_SERVICE_MICROPHONE",
  "FOREGROUND_SERVICE_MEDIA_PLAYBACK",
  "VIBRATE",
  "WAKE_LOCK",
].map((name) => `android.permission.${name}`));

/** What is wrong with the bundle's manifest, in words. Empty when nothing is. */
export function androidProblems(manifest) {
  const problems = [];
  const value = (name) => new RegExp(`\\b${name}="([^"]*)"`).exec(manifest)?.[1];
  if (value("package") !== APP_ID) problems.push(`the app id is ${value("package")}, not ${APP_ID}`);
  if (!(Number(value("android:versionCode")) > 0)) problems.push("there is no build number");
  if (!(Number(value("android:targetSdkVersion")) >= MIN_TARGET_SDK)) {
    problems.push(`it targets Android ${value("android:targetSdkVersion")}; Google Play wants ${MIN_TARGET_SDK} or higher`);
  }
  if (value("android:debuggable") === "true") problems.push("it is a debug build");
  for (const [, name] of manifest.matchAll(/<uses-permission(?:-sdk-23)?\b[^>]*\bandroid:name="([^"]+)"/g)) {
    // An app's own private permission (<app id>.DYNAMIC_…) asks nobody for anything.
    if (!name.startsWith(`${APP_ID}.`) && !ANDROID_PERMISSIONS.has(name)) problems.push(`it asks for ${name}, which the app never uses`);
  }
  return problems;
}

/** What is wrong with the iPhone app's Info.plist, in words. */
export function iosProblems(info) {
  const problems = [];
  if (info.CFBundleIdentifier !== APP_ID) problems.push(`the app id is ${info.CFBundleIdentifier}, not ${APP_ID}`);
  if (!(Number(info.CFBundleVersion) > 0)) problems.push("there is no build number");
  const sdk = Number.parseFloat(String(info.DTPlatformVersion ?? ""));
  if (!(sdk >= MIN_IOS_SDK)) problems.push(`it was built with the iOS ${info.DTPlatformVersion} kit; Apple wants ${MIN_IOS_SDK} or higher`);
  for (const key of ["NSCameraUsageDescription", "NSMicrophoneUsageDescription", "NSPhotoLibraryUsageDescription"]) {
    if (!String(info[key] ?? "").startsWith("Walkthru ")) problems.push(`${key} doesn't say in our words why Walkthru asks`);
  }
  if ((info.UIBackgroundModes ?? []).join() !== "audio") {
    problems.push(`it runs in the background for ${(info.UIBackgroundModes ?? []).join(", ") || "nothing"}; only audio is used`);
  }
  if (info.ITSAppUsesNonExemptEncryption !== false) problems.push("the encryption answer is missing");
  return problems;
}

function main([kind, facts, build]) {
  let problems;
  let files;
  if (kind === "android") {
    problems = androidProblems(fs.readFileSync(facts, "utf8"));
    files = execFileSync("unzip", ["-Z1", build], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n");
  } else if (kind === "ios") {
    problems = iosProblems(JSON.parse(fs.readFileSync(facts, "utf8")));
    files = fs.readdirSync(build, { recursive: true }).map(String);
    if (!files.includes("PrivacyInfo.xcprivacy")) problems.push("the privacy file is missing");
  } else {
    throw new Error("Say android or ios.");
  }
  // Android names the zip after its folders (assets_phoneplan_phoneplan.zip).
  if (!files.some((file) => /phone[-_]?plan\.zip$/i.test(file))) problems.push("the plan page isn't inside");
  if (problems.length) {
    console.error(`This build can't go to a store:\n${problems.map((line) => `- ${line}`).join("\n")}`);
    process.exit(1);
  }
  console.log(`Ready for the store: ${path.basename(build)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
