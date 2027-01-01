// Survey's page engine (pdf.js pages, pinch, pan, zoom, sharpness), mirrored
// byte for byte into apps/web/src/vendor/survey-viewer/src/ (KAL-953).
//
// Run from the Walkthru root:
//   node scripts/sync-survey-viewer.mjs ../survey            copy Survey's files in, rewrite the manifest
//   node scripts/sync-survey-viewer.mjs --check ../survey    fail when Survey has moved on from the mirror
//   node scripts/sync-survey-viewer.mjs --verify-only        fail when the mirror differs from its manifest
//                                                            (CI: needs no Survey checkout)
//
// The copy starts at Survey's PdfjsViewerContainer.jsx and follows every
// static, dynamic and `new URL(…, import.meta.url)` import. It stops at the
// shims: Survey files that would pull in Survey's account, agent or flag
// plumbing. Walkthru writes those itself (same path, only the exports the
// engine reads). Anything that reaches Survey's database, agent, live
// editing, flags or viewer state without a shim, or a package the mirror
// does not already use, stops the sync. The few plain files Survey shares with
// its server are named one by one (`shared`).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const MIRROR_ROOT = path.join(REPO_ROOT, "apps/web/src/vendor/survey-viewer");

export const CONFIG = Object.freeze({
  entries: [
    "src/components/PdfjsViewerContainer.jsx",
    "src/components/CompactColorPicker.jsx",
    "src/components/CounterSeriesMenu.jsx",
    "src/components/DismissBarrier.jsx",
    "src/components/PdfjsFormLayer.jsx",
    "src/components/PdfjsLinkLayer.jsx",
    "src/components/MeasureEditPopover.jsx",
    "src/components/PageGridSettings.jsx",
    "src/components/PaperOverlayMenu.jsx",
    "src/components/PinnedToolsDock.jsx",
    "src/components/pins/PinGlyphs.jsx",
    "src/components/ToolbarsMenu.jsx",
    "src/components/StrokeStyleCards.jsx",
    "src/components/TextAlignGrid.jsx",
    "src/components/TextSelectionActionBar.jsx",
    "src/components/TextMarkupLinkLayer.jsx",
    "src/components/LinkToolHost.jsx",
    "src/components/AudioNoteHost.jsx",
    "src/components/ApplyRedactionsModal.jsx",
    "src/components/SnapshotTool.jsx",
    "src/components/SignatureCard.jsx",
    "src/components/SelectionPropertiesPanel.css",
    "src/components/QuickStyleControls.jsx",
    "src/components/ThinLinesMenu.jsx",
    "src/components/dismissRules.js",
    "src/utils/nativeContextMenuGuard.js",
    "src/utils/heldRowMenu.js",
    "src/hooks/useDialogGrow.js",
    "src/utils/listGlide.js",
    "src/utils/safariFirstFrames.js",
    "src/utils/keyboardLetters.js",
    "src/utils/appContextMenuItems.js",
    "src/components/revisions/historyPageOverlay.js",
    "src/components/revisions/historyPanelStyle.js",
    "src/sidebar/BookmarksPanel.jsx",
    "src/sidebar/CommentsPanel.css",
    "src/sidebar/LayersPanel.jsx",
    "src/TabBar.css",
    "src/styles/pageGrid.css",
    "src/sidebar/RailFootFlip.jsx",
    "src/styles/swatches.css",
    "src/utils/alignMarks.js",
    "src/utils/applyToPages.js",
    "src/utils/dateWords.js",
    "src/utils/endTypingAfterPress.js",
    "src/utils/heicPhoto.js",
    "src/utils/seekableSound.js",
    "src/utils/searchMatchOptions.js",
    "src/utils/searchMatchNavigation.js",
    "src/utils/floatingUiGeometry.js",
    "src/sidebar/searchTextPanel.css",
    "src/sidebar/MarkupsPanel.css",
    "src/utils/selectModes.js",
    "src/utils/pageFarDraws.js",
    "src/utils/pdfFormPaint.js",
    "src/utils/pickClearOfBars.js",
    "src/services/pageThumbStore.js",
    "src/utils/viewerMotion.js",
    "src/mobile/sheetMotionMath.js",
    // A tap beside a menu over a drawer shuts the menu alone (KAL-1076).
    "src/mobile/oneTapOneLayer.js",
    // The plans in the iPhone apps (KAL-1087).
    "src/phonePlans/PhonePlans.jsx",
    // The phone drawers (KAL-1064): Survey's own rows, samples and color picker.
    "src/mobile/ToolDrawer.jsx",
    "src/mobile/phoneDrawers.css",
    "src/mobile/slideAway.js",
    "src/mobile/tabSlide.js",
    "src/mobile/useDockPress.js",
    "src/mobile/LassoChoices.jsx",
    "src/mobile/ViewSheet.jsx",
    "src/mobile/ShareSheet.css",
    "src/mobile/StampSheet.css",
    "src/mobile/MeasureDepthSheet.jsx",
    "src/mobile/MeasureEditSheet.jsx",
    "src/mobile/MeasureEditSheet.css",
    "src/mobile/MeasureScaleSheet.jsx",
    "src/mobile/MeasureScaleSheet.css",
    "src/utils/lassoKinds.js",
    "src/mobile/keyboardViewport.js",
    "src/hooks/useLoadoutTransition.js",
    "src/hooks/useTextHighlightMode.js",
    "src/hooks/usePenEraserFlip.js",
    "src/markLibrary/MarkLibraryPanel.jsx",
    "src/markLibrary/MarkLibrarySaveDialog.jsx",
    "src/tabs/tabStripGlide.js",
    "src/suite/walkMarkup.js",
    "src/survey/snapContentIndex.js",
    "src/utils/ruler.js",
    "src/utils/annotationSize.js",
    "src/utils/autoSelectAfterCommit.js",
    "src/utils/bookmarkDeleteUndo.js",
    "src/utils/resizeMinimum.js",
    "src/utils/selectionBarDock.js",
    "src/utils/selectionQuickBar.js",
    "src/utils/textAlignGrid.js",
    "src/utils/textMarkupRenderSpec.js",
    "src/utils/textSelectionQuickMenu.js",
    "src/utils/toolbarColourGroup.js",
    "src/utils/boxDragMove.js",
    "src/utils/calloutBend.js",
    "src/utils/calloutGeometry.js",
    "src/utils/cutRedactions.js",
    "src/utils/pdfCutPages.js",
    "src/utils/dragThreshold.js",
    "src/utils/counterGeometry.js",
    "src/utils/counterNumbering.js",
    "src/utils/drawSnap.js",
    "src/utils/eraserLook.js",
    "src/utils/commentsCsv.js",
    "src/utils/fileDrop.js",
    "src/utils/lostRelease.js",
    "src/utils/pastedText.js",
    "src/hooks/useFileDropZone.js",
    "src/utils/focusRingSource.js",
    "src/utils/groupResize.js",
    "src/utils/handleCursors.js",
    "src/utils/heldShapeAdjust.js",
    "src/utils/historyFeed.js",
    "src/utils/holdToShape.js",
    "src/utils/inkSmoothing.js",
    "src/utils/keepOnScreen.js",
    "src/utils/laserTrail.js",
    "src/utils/lineDragMath.js",
    "src/utils/lineGeometry.js",
    "src/utils/lineRenderHelpers.js",
    "src/utils/lineStyleOptions.js",
    "src/utils/markNote.js",
    "src/utils/markSubject.js",
    "src/utils/measure/dimensionLayout.js",
    "src/utils/measure/dimensionLine.js",
    "src/utils/measure/drawReadout.js",
    "src/utils/measure/measureKeys.js",
    "src/utils/menuCut.js",
    "src/utils/moveGripRoom.js",
    "src/utils/ownPress.js",
    "src/utils/pagePins.js",
    "src/utils/measure/measureFormat.js",
    "src/utils/measure/measureScale.js",
    "src/utils/measure/realLength.js",
    "src/utils/measure/segmentCaptions.js",
    "src/utils/radioGroupKeys.js",
    "src/utils/selectionHandleVisibility.js",
    "src/utils/moveModifier.js",
    "src/utils/nativeTextDragSelection.js",
    "src/utils/pageAnchoredControls.js",
    "src/utils/paperOverlays.js",
    "src/utils/pdfAnnotationAppearance.js",
    "src/utils/pdfFormFieldExport.js",
    "src/utils/blankPagePaper.js",
    "src/utils/pdfRedactionSafety.js",
    "src/utils/penTypes.js",
    "src/utils/permanentPdfRedaction.js",
    "src/utils/polySpline.js",
    "src/utils/productionPaperInk.js",
    "src/utils/responsiveToolbar.js",
    "src/utils/rotateGrabberRoom.js",
    "src/utils/rotationInputHelpers.js",
    "src/utils/snapGuides.js",
    "src/utils/squareSnap.js",
    "src/utils/swipeActions.js",
    "src/utils/excel/excel-pages.ts",
    "src/utils/excel/loadWorkbook.js",
    "src/utils/visio/visio-page-import.ts",
    "src/utils/visio/visio-read.ts",
  ],
  shims: [
    "src/agent/webmcp.js",
    "src/Icons.jsx",
    "src/components/AnnotationDropdown.jsx",
    "src/components/DialogCard.jsx",
    "src/components/MeasureScaleDialog.jsx",
    "src/components/InsertImage.jsx",
    "src/components/SelectionQuickBar.jsx",
    "src/components/Tooltip.jsx",
    "src/components/ValueSelect.jsx",
    "src/components/dialogPrompts.jsx",
    "src/utils/accountPlatform.js",
    "src/utils/propertiesPanelStore.js",
    "src/utils/serverReachable.js",
    "src/utils/surveyAnalytics.js",
    "src/featureFlags.js",
    "src/mobile/PhoneSheet.jsx",
    "src/services/annotationSpotlight.js",
    "src/services/thumbnailRender.js",
    "src/supabaseClient.js",
    "src/utils/annotationCreationCommit.js",
    "src/utils/pdfAnnotationImporter.js",
    "src/utils/plainPdf.js",
    "src/survey/markerShapes.js",
    "src/viewerShared.js",
  ],
  // Plain files Survey keeps beside its server code, so its server can load
  // them too. They import nothing but each other, and are copied like the rest.
  shared: [
    "supabase/functions/_shared/annotationToolCatalog.js",
    "supabase/functions/_shared/suite/walkMarkup.js",
    "supabase/functions/_shared/suite/pdfShownBox.js",
    "supabase/functions/_shared/utils/arrayExtrema.js",
    "supabase/functions/_shared/utils/cloudAnnotationGeometry.js",
    "supabase/functions/_shared/utils/counterGeometry.js",
    "supabase/functions/_shared/utils/deepClone.js",
    "supabase/functions/_shared/utils/historyGeometry.js",
    "supabase/functions/_shared/utils/inkGeometryTransform.js",
    "supabase/functions/_shared/utils/inkPathNormalization.js",
    "supabase/functions/_shared/utils/paperAnnotationGeometry.js",
    "supabase/functions/_shared/utils/paperInkEraser.js",
    "supabase/functions/_shared/utils/pdfAnnotationAppearance.js",
    "supabase/functions/_shared/utils/polySpline.js",
    "supabase/functions/_shared/utils/polygonBooleans.js",
    "supabase/functions/_shared/utils/revisionCloudGeometry.js",
    "supabase/functions/_shared/utils/svgBoundingBox.js",
    "supabase/functions/_shared/vendor/clipper2/Core.js",
    "supabase/functions/_shared/vendor/clipper2/Engine.js",
    "supabase/functions/_shared/vendor/martinezPolygonClipping.js",
  ],
  // A path like these is Survey's own plumbing: it must be a shim.
  deny: /supabase|(^|\/)agent\/|collab|featureFlags|viewerShared/i,
  bareImports: [
    "@cantoo/pdf-lib",
    "@dnd-kit/core",
    "@dnd-kit/sortable",
    "@dnd-kit/utilities",
    "@embedpdf/engines/pdfium-direct-engine",
    "@embedpdf/pdfium/pdfium.wasm?url",
    "pdf-lib",
    // The letters a PDF's own fonts lack, fetched only when an answer needs them.
    "@pdf-lib/fontkit",
    "regenerator-runtime/runtime.js",
    "bidi-js",
    // Opens a Visio drawing or a workbook.
    "exceljs",
    "fflate",
    // Reads iPhone photos (HEIC).
    "libheif-js/libheif-wasm/libheif.js",
    "libheif-js/libheif-wasm/libheif.wasm?url",
    "qrcode-generator",
    "react",
    "react-dom",
    "pdfjs-dist/legacy/build/pdf.mjs",
    "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url",
  ],
  // Walkthru's own files at the mirror's root. Everything else lives in src/.
  local: ["README.md", "manifest.json", "index.js", "index.d.ts", "walkthru-engine.css"],
});

const SCANNED = /\.(m?jsx?|ts)$/;
const IMPORT_RE =
  /(?:^|[^.\w$-])(?:import|export)\s*(?:[\w$*{}\s,]+?\s*from\s*)?(['"])([^'"\n]+)\1|(?:^|[^.\w$])import\(\s*(['"])([^'"\n]+)\3\s*\)|new URL\(\s*(['"])([^'"\n]+)\5\s*,\s*import\.meta\.url/g;
// A stylesheet brings its fonts and pictures: url("./fonts/a.woff2").
const CSS_URL_RE = /url\(\s*(['"]?)(\.{1,2}\/[^'")]+)\1\s*\)/g;
const FLAG_RE = /isFeatureOn\(\s*(['"])([\w-]+)\1/g;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const posix = (p) => p.split(path.sep).join("/");

/** Comments out, so a word "import" in prose is never read as an import. */
export function stripComments(source) {
  let out = "";
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const c = source[i];
    const n = source[i + 1];
    if (quote) {
      out += c;
      if (c === "\\") {
        out += n ?? "";
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      quote = c;
      out += c;
      i += 1;
      continue;
    }
    if (c === "/" && n === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && n === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end < 0 ? source.length : end + 2;
      out += source.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/** Every module a file asks for: { spec, names } (names only for static named imports). */
export function readImports(source) {
  const code = stripComments(source);
  const found = [];
  IMPORT_RE.lastIndex = 0;
  let m;
  while ((m = IMPORT_RE.exec(code))) {
    const spec = m[2] ?? m[4] ?? m[6];
    if (!spec) continue;
    const clause = m[2] ? m[0].slice(0, m[0].lastIndexOf(m[1] + spec)) : "";
    found.push({ spec, names: importedNames(clause) });
  }
  return found;
}

function importedNames(clause) {
  const names = new Set();
  const body = clause.replace(/^[^\w$]*(?:import|export)\s*/, "").replace(/\s*from\s*$/, "").trim();
  if (!body) return [];
  const braces = body.match(/\{([^}]*)\}/);
  if (braces) {
    for (const part of braces[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/)[0].trim();
      if (name && name !== "type") names.add(name);
    }
  }
  const head = body.replace(/\{[^}]*\}/, "").replace(/,/g, " ").trim();
  if (head.startsWith("* as")) names.add("*");
  else if (head && !clause.trimStart().startsWith("export")) names.add("default");
  return [...names];
}

export function readFlagKeys(source) {
  const keys = new Set();
  const code = stripComments(source);
  FLAG_RE.lastIndex = 0;
  let m;
  while ((m = FLAG_RE.exec(code))) keys.add(m[2]);
  return [...keys];
}

/** The names a shim exports (static `export` forms only). */
export function readExports(source) {
  const code = stripComments(source);
  const names = new Set();
  for (const m of code.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/g)) names.add(m[1]);
  for (const m of code.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const bits = part.trim().split(/\s+as\s+/);
      const name = (bits[1] ?? bits[0]).trim();
      if (name) names.add(name);
    }
  }
  if (/export\s+default\b/.test(code)) names.add("default");
  return [...names];
}

function resolveRelative(root, fromRel, spec) {
  const clean = spec.split("?")[0];
  const base = posix(path.normalize(path.join(path.posix.dirname(fromRel), clean)));
  for (const candidate of [base, `${base}.js`, `${base}.jsx`, `${base}.mjs`, `${base}/index.js`, `${base}/index.jsx`]) {
    const abs = path.join(root, candidate);
    if (existsSync(abs) && statSync(abs).isFile()) return candidate;
  }
  return null;
}

/**
 * Walks the engine's import graph inside `root` (a Survey checkout or the
 * mirror). Returns the files to copy, the shims reached with the names asked
 * of each, the bare imports, the flag keys, and every problem found.
 */
export function walkGraph(root, config = CONFIG) {
  const shims = new Set(config.shims);
  const shared = new Set(config.shared ?? []);
  const files = new Set();
  const shimUse = new Map();
  const bare = new Set();
  const flagKeys = new Set();
  const problems = [];
  const queue = [...config.entries];
  const seen = new Set();
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    if (!existsSync(path.join(root, rel))) {
      problems.push(`missing file ${rel}`);
      continue;
    }
    files.add(rel);
    if (rel.endsWith(".css")) {
      for (const [, , spec] of stripComments(readFileSync(path.join(root, rel), "utf8")).matchAll(CSS_URL_RE)) {
        const target = resolveRelative(root, rel, spec);
        if (target) queue.push(target);
        else problems.push(`cannot resolve "${spec}" from ${rel}`);
      }
      continue;
    }
    if (!SCANNED.test(rel)) continue;
    const source = readFileSync(path.join(root, rel), "utf8");
    for (const key of readFlagKeys(source)) flagKeys.add(key);
    const imports = readImports(source);
    const stray = shared.has(rel) && imports.find(({ spec }) => !spec.startsWith(".") || !shared.has(resolveRelative(root, rel, spec)));
    if (stray) problems.push(`${rel} imports ${stray.spec}: a shared file may import only shared files`);
    for (const { spec, names } of imports) {
      if (!spec.startsWith(".")) {
        bare.add(spec);
        if (!config.bareImports.includes(spec)) problems.push(`new package import "${spec}" in ${rel}`);
        continue;
      }
      const target = resolveRelative(root, rel, spec);
      if (!target) {
        problems.push(`cannot resolve "${spec}" from ${rel}`);
        continue;
      }
      if (shims.has(target)) {
        const use = shimUse.get(target) ?? new Set();
        for (const name of names) use.add(name);
        shimUse.set(target, use);
        continue;
      }
      if (config.deny.test(target) && !shared.has(target)) problems.push(`${rel} reaches ${target}: Survey plumbing needs a shim`);
      queue.push(target);
    }
  }
  return {
    files: [...files].sort(),
    shims: Object.fromEntries([...shimUse].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, [...v].sort()])),
    bareImports: [...bare].sort(),
    flagKeys: [...flagKeys].sort(),
    problems,
  };
}

function listFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...listFiles(abs, base));
    else out.push(posix(path.relative(base, abs)));
  }
  return out.sort();
}

export function readManifest(mirrorRoot) {
  const file = path.join(mirrorRoot, "manifest.json");
  if (!existsSync(file)) throw new Error(`no manifest at ${file}`);
  return JSON.parse(readFileSync(file, "utf8"));
}

/** The keys of the featureFlags shim's PINNED_FLAGS table (read as text, never run). */
export function readPinnedFlagKeys(source) {
  const code = stripComments(source);
  const start = code.search(/PINNED_FLAGS\s*=/);
  if (start < 0) return null;
  const open = code.indexOf("{", start);
  const close = code.indexOf("}", open);
  if (open < 0 || close < 0) return null;
  return [...code.slice(open + 1, close).matchAll(/(?:^|[{,])\s*(['"]?)([\w-]+)\1\s*:/g)].map((m) => m[2]);
}

function pinnedFlagKeys(mirrorRoot) {
  const shim = path.join(mirrorRoot, "src/featureFlags.js");
  return existsSync(shim) ? readPinnedFlagKeys(readFileSync(shim, "utf8")) : null;
}

/** Checks the mirror against its manifest. No Survey checkout needed. Returns problems. */
export async function verifyMirror(mirrorRoot = MIRROR_ROOT, config = CONFIG) {
  const problems = [];
  let manifest;
  try {
    manifest = readManifest(mirrorRoot);
  } catch (error) {
    return [String(error.message ?? error)];
  }
  const files = manifest.files ?? {};
  for (const [rel, hash] of Object.entries(files)) {
    const abs = path.join(mirrorRoot, rel);
    if (!existsSync(abs)) problems.push(`missing ${rel}`);
    else if (sha256(readFileSync(abs)) !== hash) problems.push(`${rel} differs from Survey's copy (edit it in Survey, then sync)`);
  }
  const known = new Set([...Object.keys(files), ...Object.keys(manifest.shims ?? {}), ...(manifest.types ?? [])]);
  for (const rel of listFiles(path.join(mirrorRoot, "src"))) {
    if (!known.has(`src/${rel}`)) problems.push(`src/${rel} is not in the manifest`);
  }
  for (const rel of listFiles(mirrorRoot)) {
    if (rel.startsWith("src/")) continue;
    if (!config.local.includes(rel) && !known.has(rel)) problems.push(`${rel} is not one of the mirror's own files`);
  }
  for (const rel of manifest.types ?? []) {
    if (!existsSync(path.join(mirrorRoot, rel))) problems.push(`missing type file ${rel}`);
  }

  const graph = walkGraph(mirrorRoot, { ...config, entries: manifest.entries ?? config.entries });
  problems.push(...graph.problems);
  const want = Object.keys(files).sort();
  for (const rel of graph.files) if (!files[rel]) problems.push(`${rel} is imported but not in the manifest`);
  for (const rel of want) if (!graph.files.includes(rel)) problems.push(`${rel} is in the manifest but nothing imports it`);
  for (const [shim, names] of Object.entries(graph.shims)) {
    const abs = path.join(mirrorRoot, shim);
    if (!existsSync(abs)) {
      problems.push(`missing shim ${shim}`);
      continue;
    }
    const exported = new Set(readExports(readFileSync(abs, "utf8")));
    for (const name of names) {
      if (name === "*") continue;
      if (!exported.has(name)) problems.push(`shim ${shim} does not export ${name}`);
    }
    const listed = manifest.shims?.[shim] ?? [];
    if (listed.join() !== names.join()) problems.push(`shim ${shim} imports changed: manifest ${listed.join(",")} vs code ${names.join(",")}`);
  }
  for (const shim of Object.keys(manifest.shims ?? {})) {
    if (!graph.shims[shim]) problems.push(`shim ${shim} is in the manifest but nothing imports it`);
  }
  if ((manifest.flagKeys ?? []).join() !== graph.flagKeys.join()) {
    problems.push(`flag keys changed: manifest ${(manifest.flagKeys ?? []).join(",")} vs code ${graph.flagKeys.join(",")}`);
  }
  const pinned = pinnedFlagKeys(mirrorRoot);
  if (graph.flagKeys.length && pinned) {
    for (const key of graph.flagKeys) if (!pinned.includes(key)) problems.push(`flag "${key}" is not pinned in src/featureFlags.js`);
  }
  return problems;
}

function surveyCommit(surveyRoot) {
  try {
    return execFileSync("git", ["-C", surveyRoot, "rev-parse", "HEAD"], { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/** What Survey has now that the mirror does not (or the other way). Returns problems. */
export function checkMirror(surveyRoot, mirrorRoot = MIRROR_ROOT, config = CONFIG) {
  const graph = walkGraph(surveyRoot, config);
  const problems = [...graph.problems];
  let manifest;
  try {
    manifest = readManifest(mirrorRoot);
  } catch (error) {
    return [...problems, String(error.message ?? error)];
  }
  const files = manifest.files ?? {};
  for (const rel of graph.files) {
    const hash = sha256(readFileSync(path.join(surveyRoot, rel)));
    if (!files[rel]) problems.push(`Survey added ${rel}`);
    else if (files[rel] !== hash) problems.push(`Survey changed ${rel}`);
  }
  for (const rel of Object.keys(files)) if (!graph.files.includes(rel)) problems.push(`Survey no longer uses ${rel}`);
  for (const [shim, names] of Object.entries(graph.shims)) {
    if ((manifest.shims?.[shim] ?? []).join() !== names.join()) problems.push(`Survey asks shim ${shim} for ${names.join(",")}`);
  }
  if ((manifest.flagKeys ?? []).join() !== graph.flagKeys.join()) problems.push(`Survey's engine reads flags ${graph.flagKeys.join(",")}`);
  return problems;
}

/** Copies Survey's engine into the mirror and rewrites the manifest. Throws on a problem. */
export function syncMirror(surveyRoot, mirrorRoot = MIRROR_ROOT, config = CONFIG) {
  const graph = walkGraph(surveyRoot, config);
  if (graph.problems.length) throw new Error(`sync stopped:\n  ${graph.problems.join("\n  ")}`);
  let previous = {};
  try {
    previous = readManifest(mirrorRoot);
  } catch {
    previous = {};
  }
  const files = {};
  for (const rel of Object.keys(previous.files ?? {})) {
    if (!graph.files.includes(rel)) rmSync(path.join(mirrorRoot, rel), { force: true });
  }
  for (const rel of graph.files) {
    const bytes = readFileSync(path.join(surveyRoot, rel));
    const dest = path.join(mirrorRoot, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
    files[rel] = sha256(bytes);
  }
  const manifest = {
    source: "Survey (Kal Voe). Copied byte for byte by scripts/sync-survey-viewer.mjs; never edit src/ here.",
    surveyCommit: surveyCommit(surveyRoot),
    entries: config.entries,
    files,
    shims: graph.shims,
    bareImports: graph.bareImports,
    flagKeys: graph.flagKeys,
    types: previous.types ?? [],
  };
  writeFileSync(path.join(mirrorRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

async function main(argv) {
  const args = argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const survey = args.find((a) => !a.startsWith("--"));
  const report = (problems, ok) => {
    if (problems.length) {
      console.error(`Survey viewer mirror: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
      process.exitCode = 1;
    } else console.log(ok);
  };
  if (flags.has("--verify-only")) {
    report(await verifyMirror(), "Survey viewer mirror matches its manifest.");
    return;
  }
  const surveyRoot = path.resolve(survey ?? "../survey");
  if (flags.has("--check")) {
    report(checkMirror(surveyRoot), "Survey viewer mirror is up to date with Survey.");
    return;
  }
  const manifest = syncMirror(surveyRoot);
  console.log(`Copied ${Object.keys(manifest.files).length} Survey files at ${manifest.surveyCommit}.`);
  report(await verifyMirror(), "Survey viewer mirror matches its manifest.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv);
}
