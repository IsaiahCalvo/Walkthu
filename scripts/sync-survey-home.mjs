// Survey's Home rules, mirrored byte for byte into apps/web/src/vendor/survey-home/
// (KAL-966): the account's name (src/home/accountName.js), count words
// (src/home/countLabel.js), which rows a click picks
// (src/home/documentSelection.js), the middle cut of a long file name
// (src/home/fileNameDisplay.js), the New / Import window's papers, sizes and
// look (src/home/newImport.js and .css, KAL-1067), the save window (src/home/saveToDrive.js
// and .css, KAL-1073), the file window, what feeds it and the lists kept on the
// device (src/home/fileBrowser.js and .css, driveSource.js, keptLists.js,
// KAL-1082), Settings: its sections and settings, the search over them, the
// window and its look, and the words and reads of Sign-in and security,
// Connected services and Sync (src/home/settingsSections.js, settingsSearch.js,
// settingsWindow.js and .css, settingsSecurity.js, settingsConnected.js,
// settingsSync.js, KAL-1088), the ruled, graph and music papers
// (src/home/paperTemplates.js, KAL-1001), the words for something that failed
// (src/utils/failureWords.js, KAL-1003), whether the server answers
// (src/utils/serverReachable.js), a web filter that answers in its place
// (src/utils/webFilterAnswer.js, KAL-1053), a delete that waits for Undo
// (src/utils/undoWindow.js, both KAL-1018), a sign-in that ran out with no
// internet (src/utils/quickOfflineAuth.js, src/utils/signedInRequestGuard.js,
// KAL-1038), a computer whose clock is wrong (src/utils/signInClock.js,
// KAL-1053), a text file's letters (src/utils/textOfBytes.js), how far a notice moves off an open side panel
// (src/utils/toastShift.js), a page the browser translated
// (src/utils/translatedPage.js), a browser set to keep no site data
// (src/utils/browserKeepsNothing.js), the one Kal Voe sign-in page (src/utils/kalvoeAccounts.js,
// KAL-1057), a sign-in that still waits for its second step (src/utils/secondStep.js),
// a passkey asked for from an app (src/utils/passkeyHandOver.js), the check that
// a person is signing in (src/utils/humanCheck.js, all KAL-1086)
// and each person's chip colour (src/utils/userColors.js). Then the project page's and the library's rules
// (KAL-1001), which import each other. Survey holds the one copy; Walkthru's
// Home reads these.
//
// Run from the Walkthru root:
//   node scripts/sync-survey-home.mjs ../Survey            copy Survey's files in, rewrite the manifest
//   node scripts/sync-survey-home.mjs --check ../Survey    fail when Survey has moved on from the mirror
//   node scripts/sync-survey-home.mjs --verify-only        fail when the mirror differs from its manifest
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const MIRROR_ROOT = path.join(REPO_ROOT, "apps/web/src/vendor/survey-home");
/** Survey files copied in flat. Each must import nothing but a package both apps have, so the copy runs as it is. */
const FLAT_FILES = ["src/home/accountName.js", "src/home/countLabel.js", "src/home/documentSelection.js", "src/home/driveSource.js", "src/home/fileBrowser.css", "src/home/fileBrowser.js", "src/home/fileNameDisplay.js", "src/home/keptLists.js", "src/home/newImport.css", "src/home/newImport.js", "src/home/paperTemplates.js", "src/home/saveToDrive.css", "src/home/saveToDrive.js", "src/home/settingsConnected.js", "src/home/settingsSearch.js", "src/home/settingsSections.js", "src/home/settingsSecurity.js", "src/home/settingsSync.js", "src/home/settingsWindow.css", "src/home/settingsWindow.js", "src/utils/browserKeepsNothing.js", "src/utils/failureWords.js", "src/utils/humanCheck.js", "src/utils/kalvoeAccounts.js", "src/utils/passkeyHandOver.js", "src/utils/quickOfflineAuth.js", "src/utils/secondStep.js", "src/utils/serverReachable.js", "src/utils/signInClock.js", "src/utils/signedInRequestGuard.js", "src/utils/textOfBytes.js", "src/utils/toastShift.js", "src/utils/translatedPage.js", "src/utils/undoWindow.js", "src/utils/userColors.js", "src/utils/webFilterAnswer.js"];
/** Survey files that import each other. They keep Survey's own folders, so those imports still point at one another. */
const TREE_FILES = ["src/home/accessRows.js", "src/home/inviteSendSummary.js", "src/home/projectNameRules.js", "src/library/libraryModel.js", "src/library/libraryStore.js", "src/projectAccess/projectAccess.js", "src/projectItems/projectActivity.js", "src/projectItems/projectItems.js", "src/projectPhotos/projectPhotos.js", "src/teamPlus/teamCsv.js", "src/utils/dateWords.js", "src/utils/localDay.js", "src/utils/searchText.js"];
const SHARED_PACKAGES = ["@supabase/auth-js"];
export const FILES = Object.freeze([...FLAT_FILES, ...TREE_FILES]);

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const mirrorPath = (file) => path.join(MIRROR_ROOT, TREE_FILES.includes(file) ? path.relative("src", file) : path.basename(file));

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
    const source = bytes.toString("utf8");
    const imports = [...source.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s+['"]([^'"]+)['"]/gm)]
      .filter((match) => !SHARED_PACKAGES.includes(match[1]))
      .map((match) => path.posix.join(path.posix.dirname(file), match[1]));
    // A flat file may import another from the same Survey folder: both land side by side.
    const followed = TREE_FILES.includes(file)
      ? imports.every((target) => TREE_FILES.includes(target))
      : imports.every((target) => FLAT_FILES.includes(target) && path.posix.dirname(target) === path.posix.dirname(file));
    if (/\bimport\(|\brequire\(|^\s*import\s+['"]/m.test(source) || (imports.length > 0 && !followed)) {
      throw new Error(`${file} imports a module the mirror doesn't have; add it in scripts/sync-survey-home.mjs`);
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
      console.error(`The Survey Home mirror differs from its manifest: ${bad.join(", ")}. Run node scripts/sync-survey-home.mjs ../Survey instead of editing it.`);
      process.exit(1);
    }
    console.log("The Survey Home mirror matches its manifest.");
    return;
  }
  const surveyRoot = path.resolve(args[0] ?? "../Survey");
  const files = readSurvey(surveyRoot);
  if (argv.includes("--check")) {
    const manifest = readManifest();
    const moved = files.filter(({ file, bytes }) => manifest.files?.[file] !== sha256(bytes)).map(({ file }) => file);
    if (moved.length) {
      console.error(`Survey changed ${moved.join(", ")} since the mirror was copied. Run node scripts/sync-survey-home.mjs ${args[0] ?? "../Survey"}.`);
      process.exit(1);
    }
    console.log("The Survey Home mirror matches Survey.");
    return;
  }
  const manifest = { surveyCommit: surveyCommit(surveyRoot), files: {} };
  for (const { file, bytes } of files) {
    mkdirSync(path.dirname(mirrorPath(file)), { recursive: true });
    writeFileSync(mirrorPath(file), bytes);
    manifest.files[file] = sha256(bytes);
  }
  writeFileSync(path.join(MIRROR_ROOT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Copied ${files.length} files from Survey ${manifest.surveyCommit.slice(0, 7)}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main(process.argv.slice(2));
