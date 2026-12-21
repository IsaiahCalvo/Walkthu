// Survey's suite colour and motion file (src/styles/suite-tokens.css, made from
// SUITE-RULES), mirrored byte for byte into apps/web/src/vendor/survey-look/
// (KAL-966). Survey holds the one copy; globals.css points Walkthru's colour and motion names at it.
//
// Run from the Walkthru root:
//   node scripts/sync-survey-look.mjs ../Survey            copy Survey's files in, rewrite the manifest
//   node scripts/sync-survey-look.mjs --check ../Survey    fail when Survey has moved on from the mirror
//   node scripts/sync-survey-look.mjs --verify-only        fail when the mirror differs from its manifest
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const MIRROR_ROOT = path.join(REPO_ROOT, "apps/web/src/vendor/survey-look");
/** Survey files copied in. Each must import nothing, so the copy runs as it is. */
export const FILES = Object.freeze(["src/styles/suite-tokens.css"]);

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const mirrorPath = (file) => path.join(MIRROR_ROOT, path.basename(file));

function surveyCommit(surveyRoot) {
  try {
    return execFileSync("git", ["-C", surveyRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function readSurvey(surveyRoot) {
  return FILES.map((file) => {
    const full = path.join(surveyRoot, file);
    if (!existsSync(full)) throw new Error(`Survey has no ${file}`);
    const bytes = readFileSync(full);
    if (/^\s*import\s|\bimport\(|\brequire\(/m.test(bytes.toString("utf8"))) {
      throw new Error(`${file} imports another module now; teach scripts/sync-survey-look.mjs to follow it`);
    }
    return { file, bytes };
  });
}

export function readManifest() {
  return JSON.parse(readFileSync(path.join(MIRROR_ROOT, "manifest.json"), "utf8"));
}

/** The mirror's files that differ from the manifest (empty when they match). */
export function verifyMirror() {
  const manifest = readManifest();
  const bad = [];
  for (const file of FILES) {
    const want = manifest.files?.[file];
    const full = mirrorPath(file);
    if (!want || !existsSync(full) || sha256(readFileSync(full)) !== want) bad.push(file);
  }
  return bad;
}

function main(argv) {
  const args = argv.filter((a) => !a.startsWith("--"));
  if (argv.includes("--verify-only")) {
    const bad = verifyMirror();
    if (bad.length) {
      console.error(`The Survey look mirror differs from its manifest: ${bad.join(", ")}. Run node scripts/sync-survey-look.mjs ../Survey instead of editing it.`);
      process.exit(1);
    }
    console.log("The Survey look mirror matches its manifest.");
    return;
  }
  const surveyRoot = path.resolve(args[0] ?? "../Survey");
  const files = readSurvey(surveyRoot);
  if (argv.includes("--check")) {
    const manifest = readManifest();
    const moved = files.filter(({ file, bytes }) => manifest.files?.[file] !== sha256(bytes)).map(({ file }) => file);
    if (moved.length) {
      console.error(`Survey changed ${moved.join(", ")} since the mirror was copied. Run node scripts/sync-survey-look.mjs ${args[0] ?? "../Survey"}.`);
      process.exit(1);
    }
    console.log("The Survey look mirror matches Survey.");
    return;
  }
  const manifest = { surveyCommit: surveyCommit(surveyRoot), files: {} };
  for (const { file, bytes } of files) {
    writeFileSync(mirrorPath(file), bytes);
    manifest.files[file] = sha256(bytes);
  }
  writeFileSync(path.join(MIRROR_ROOT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Copied ${files.length} files from Survey ${manifest.surveyCommit.slice(0, 7)}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main(process.argv.slice(2));
