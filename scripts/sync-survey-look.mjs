// Survey's suite file of colours, motion and bar sizes (src/styles/suite-tokens.css,
// made from SUITE-RULES) and its file of icons (src/utils/suiteIcons.js, made from
// its Icons.jsx), and its rule for black pictures on Dark pages
// (src/utils/lightInkPictures.js), mirrored byte for byte into apps/web/src/vendor/survey-look/
// (KAL-966, KAL-1023), and its styles for Windows contrast themes
// (src/styles/contrastTheme.css, KAL-1048), its mark for the button under a
// finger (src/utils/glyphOnlyButtons.js, KAL-1018), and what a page taken out of a PDF
// takes along (supabase/functions/_shared/suite/pdfOwnPictures.js, KAL-1055). Survey holds the one copy; globals.css points Walkthru's
// names at the first, components/ui/suite-icon.tsx draws from the second.
// The tool glyphs the bars use as masks (public/survey-icons/tools/*.svg) are
// written from the icon file too, so no icon is typed twice.
//
// Run from the Walkthru root:
//   node scripts/sync-survey-look.mjs ../Survey            copy Survey's files in, rewrite the manifest
//   node scripts/sync-survey-look.mjs --check ../Survey    fail when Survey has moved on from the mirror
//   node scripts/sync-survey-look.mjs --verify-only        fail when the mirror differs from its manifest
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const MIRROR_ROOT = path.join(REPO_ROOT, "apps/web/src/vendor/survey-look");
/** Survey files copied in. Each may import only a package both apps have, or a STAND_IN, so the copy runs as it is. */
export const FILES = Object.freeze(["src/styles/suite-tokens.css", "src/styles/contrastTheme.css", "src/utils/suiteIcons.js", "src/utils/brandLogos.js", "src/utils/lightInkPictures.js", "src/utils/glyphOnlyButtons.js", "supabase/functions/_shared/suite/pdfOwnPictures.js"]);
/** What a copied file may import: `./darkPages.js` is Walkthru's own, beside the copy. */
const ALLOWED_IMPORTS = ["react", "./darkPages.js"];

export const TOOL_ROOT = path.join(REPO_ROOT, "apps/web/public/survey-icons/tools");
/** Each tool glyph's file name, and the icon it holds. */
export const TOOL_GLYPHS = Object.freeze({
  "area-redact": "iconAreaRedactTool",
  "arrow": "iconArrow",
  "audio-note": "iconAudioNote",
  "callout": "iconCallout",
  "cloud": "iconShapeCloud",
  "counter": "iconCounter",
  "draw-group": "iconDrawGroup",
  "ellipse": "iconEllipse",
  "eraser": "iconEraser",
  "format-bold": "iconFormatBold",
  "format-italic": "iconFormatItalic",
  "format-strikethrough": "iconFormatStrikethrough",
  "format-underline": "iconFormatUnderline",
  "highlight-text": "iconTextHighlightTool",
  "highlighter": "iconHighlighter",
  "hyperlink": "iconHyperlink",
  "image": "iconImage",
  "insert-group": "iconInsertGroup",
  "lasso-select-rounded": "iconLassoSelect",
  "line": "iconLine",
  "measure-angle": "iconMeasureAngle",
  "measure-area": "iconMeasureArea",
  "measure-group": "iconTapeMeasure",
  "measure-length": "iconMeasureLength",
  "measure-perimeter": "iconMeasurePerimeter",
  "measure-polylength": "iconMeasurePolylength",
  "measure-scale": "iconMeasureScale",
  "measure-volume": "iconMeasureVolume",
  "measure-wall-area": "iconMeasureWallArea",
  "pan": "iconPan",
  "pen": "iconPen",
  "polygon": "iconPolygon",
  "polyline": "iconPolyline",
  "rect": "iconRect",
  "ruler": "iconRuler",
  "select": "iconSelectGroup",
  "selection-cursor-rounded": "iconSelectCursor",
  "shapes-group": "iconShapes",
  "signature": "iconSignature",
  "snapshot": "iconSnapshot",
  "stamp": "iconStamp",
  "text-box": "iconTextBox",
  "text-group": "iconTextGroup",
  "text-hyperlink": "iconFormatHyperlink",
  "text-redact": "iconTextRedactTool",
  "text-remove": "iconTextRemoveTool",
  "text-select-rounded": "iconTextSelect",
  "text-squiggly": "iconTextSquiggleTool",
  "text-strikeout": "iconTextStrikeTool",
  "text-underline": "iconTextUnderlineTool",
});

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const mirrorPath = (file) => path.join(MIRROR_ROOT, path.basename(file));

/** The tool glyph files as the mirrored icon file has them. */
export async function toolGlyphFiles() {
  const icons = await import(pathToFileURL(path.join(MIRROR_ROOT, "suiteIcons.js")).href);
  return Object.entries(TOOL_GLYPHS).map(([name, icon]) => {
    if (!icons[icon]) throw new Error(`Survey has no ${icon} now; point ${name}.svg at another icon`);
    return {
      file: path.join(TOOL_ROOT, `${name}.svg`),
      text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${icons[icon].box}">${icons[icon].body}</svg>\n`,
    };
  });
}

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
    const source = bytes.toString("utf8").replace(/^import\s[^;]*?\sfrom\s+['"]([^'"]+)['"];?$/gm, (line, from) => (ALLOWED_IMPORTS.includes(from) ? "" : line));
    if (/^\s*import\s|\bimport\(|\brequire\(/m.test(source)) {
      throw new Error(`${file} imports another module now; teach scripts/sync-survey-look.mjs to follow it`);
    }
    return { file, bytes };
  });
}

export function readManifest() {
  return JSON.parse(readFileSync(path.join(MIRROR_ROOT, "manifest.json"), "utf8"));
}

/** The mirror's files that differ from the manifest, and the tool glyphs that
 * differ from the mirrored icon file (empty when they match). */
export async function verifyMirror() {
  const manifest = readManifest();
  const bad = [];
  for (const file of FILES) {
    const want = manifest.files?.[file];
    const full = mirrorPath(file);
    if (!want || !existsSync(full) || sha256(readFileSync(full)) !== want) bad.push(file);
  }
  for (const { file, text } of await toolGlyphFiles()) {
    if (!existsSync(file) || readFileSync(file, "utf8") !== text) bad.push(path.relative(REPO_ROOT, file));
  }
  return bad;
}

async function main(argv) {
  const args = argv.filter((a) => !a.startsWith("--"));
  if (argv.includes("--verify-only")) {
    const bad = await verifyMirror();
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
  const names = readFileSync(path.join(MIRROR_ROOT, "suiteIcons.js"), "utf8").match(/(?<=^export const )icon\w+/gm);
  writeFileSync(path.join(MIRROR_ROOT, "suiteIcons.d.ts"), `// Types for Survey's suiteIcons.js, written by scripts/sync-survey-look.mjs.
export interface SuiteIconShape {
  readonly box: string;
  readonly body: string;
}
${names.map((name) => `export declare const ${name}: SuiteIconShape;`).join("\n")}
`);
  const logos = await import(pathToFileURL(path.join(MIRROR_ROOT, "brandLogos.js")).href);
  writeFileSync(path.join(MIRROR_ROOT, "brandLogos.d.ts"), `// Types for Survey's brandLogos.js, written by scripts/sync-survey-look.mjs.
import type { SuiteIconShape } from "./suiteIcons";
/** Another maker's logo: an address for an <img>. */
export interface BrandLogoPicture {
  readonly src: string;
}
${Object.entries(logos).map(([name, logo]) => `export declare const ${name}: ${logo.src ? "BrandLogoPicture" : "SuiteIconShape"};`).join("\n")}
`);
  for (const { file, text } of await toolGlyphFiles()) writeFileSync(file, text);
  console.log(`Copied ${files.length} files from Survey ${manifest.surveyCommit.slice(0, 7)}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main(process.argv.slice(2));
