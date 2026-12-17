#!/usr/bin/env node
// Packs the phone plan page (KAL-953 step 2) into the phone app.
//
// apps/web builds the page into apps/web/dist-phone-plan/ (npm run
// build:phone-plan -w @walkthrough/web). This zips that folder, files in a
// fixed order with a fixed date so the same page always makes the same zip,
// into apps/mobile/assets/phone-plan/phone-plan.zip with a manifest beside
// it (phone-plan.json: the zip's hash, the bridge version the page speaks,
// the build). The phone app bundles the zip as an asset and unpacks it once
// per hash (apps/mobile/src/lib/phonePlanBundle.ts). Neither file is
// committed: the phone app runs without them and keeps its own plan screen.
//
//   node scripts/pack-phone-plan.mjs            pack the page already built
//   node scripts/pack-phone-plan.mjs --build    build it first
//   --if-possible                               never fail (npm start): say
//                                               why and leave no pack
//   --eas                                       for an EAS build: pack only
//                                               for Nightly, the one channel
//                                               the phone-plan-engine flag is
//                                               on, and fail the build there
//                                               if it can't pack; skip others
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const DEFAULT_DIST = path.join(repoRoot, "apps/web/dist-phone-plan");
export const DEFAULT_OUT = path.join(repoRoot, "apps/mobile/assets/phone-plan");
const BRIDGE_SOURCE = path.join(repoRoot, "packages/shared/src/phone-plan-bridge.ts");
const FIXED_DATE = new Date(Date.UTC(2020, 0, 1));

/** The bridge version the page was built against, read from the source as text. */
export function readBridgeVersion(source = fs.readFileSync(BRIDGE_SOURCE, "utf8")) {
  const match = /export const PHONE_PLAN_BRIDGE_VERSION = (\d+);/.exec(source);
  if (!match) throw new Error("PHONE_PLAN_BRIDGE_VERSION not found in phone-plan-bridge.ts");
  return Number(match[1]);
}

/** Every file under `dir`, as forward-slash paths, sorted. */
export function listFiles(dir, base = dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(full, base));
    else if (entry.isFile()) files.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return files.sort();
}

export async function packPhonePlan({
  distDir = DEFAULT_DIST,
  outDir = DEFAULT_OUT,
  bridgeVersion = readBridgeVersion(),
  build = "unknown",
} = {}) {
  const entry = path.join(distDir, "phone-plan.html");
  if (!fs.existsSync(entry)) {
    throw new Error(`No phone plan page at ${entry}. Build it with: npm run build:phone-plan -w @walkthrough/web`);
  }
  const JSZip = require("jszip");
  const zip = new JSZip();
  const files = listFiles(distDir);
  for (const file of files) {
    zip.file(file, fs.readFileSync(path.join(distDir, file)), { date: FIXED_DATE, createFolders: false });
  }
  const bytes = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
    platform: "UNIX",
  });
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  const manifest = {
    hash,
    bridgeVersion,
    entry: "phone-plan.html",
    files: files.length,
    bytes: bytes.length,
    build,
  };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "phone-plan.zip"), bytes);
  fs.writeFileSync(path.join(outDir, "phone-plan.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}

function gitStamp() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/**
 * Whether an EAS build packs the page: Nightly does (the flag is on there,
 * and a Nightly build without the page would quietly show the old plan), any
 * other profile doesn't (the flag is off, and the app is smaller without it).
 */
export function easPacks(env = process.env) {
  return env.EAS_BUILD_PROFILE === "nightly" || env.EXPO_PUBLIC_RELEASE_CHANNEL === "nightly";
}

async function main(argv) {
  const buildFirst = argv.includes("--build");
  const eas = argv.includes("--eas");
  if (eas && !easPacks()) {
    console.log(`phone plan page not packed: EAS profile ${process.env.EAS_BUILD_PROFILE ?? "(none)"} isn't Nightly`);
    return;
  }
  // An EAS Nightly build must carry the page; npm start may go without it.
  const lenient = argv.includes("--if-possible") && !eas;
  try {
    if (buildFirst) {
      execFileSync("npm", ["run", "build:phone-plan", "-w", "@walkthrough/web"], { cwd: repoRoot, stdio: "inherit" });
    }
    // PHONE_PLAN_DIST: pack a page built elsewhere (and the script's own test).
    const distDir = process.env.PHONE_PLAN_DIST || DEFAULT_DIST;
    const manifest = await packPhonePlan({ build: gitStamp(), distDir });
    console.log(
      `phone plan page packed: ${manifest.files} files, ${(manifest.bytes / 1024 / 1024).toFixed(1)} MB, hash ${manifest.hash}`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!lenient) {
      console.error(message);
      process.exitCode = 1;
      return;
    }
    // The phone app keeps its own plan screen without the pack.
    console.warn(`phone plan page not packed (the app shows its own plan screen): ${message}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
