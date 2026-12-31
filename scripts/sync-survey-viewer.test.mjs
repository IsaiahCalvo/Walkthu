import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  checkMirror,
  readExports,
  readImports,
  readPinnedFlagKeys,
  syncMirror,
  verifyMirror,
  walkGraph,
} from "./sync-survey-viewer.mjs";

const CONFIG = {
  entries: ["src/components/Engine.jsx"],
  shims: ["src/featureFlags.js", "src/agent/webmcp.js"],
  deny: /supabase|(^|\/)agent\/|collab|featureFlags|viewerShared/i,
  bareImports: ["react", "pdfjs-dist/legacy/build/pdf.mjs"],
  local: ["README.md", "manifest.json", "index.js", "index.d.ts", "walkthru-engine.css"],
};

function write(root, rel, text) {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function fixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "survey-viewer-"));
  const survey = path.join(dir, "survey");
  const mirror = path.join(dir, "mirror");
  write(survey, "src/components/Engine.jsx", [
    "import { useState } from 'react';",
    "import { glide } from '../utils/glide';",
    "import '../styles/reveal.css';",
    "import { isFeatureOn } from '../featureFlags.js';",
    "import { registerAgentViewer } from '../agent/webmcp';",
    "// import { notThis } from '../utils/notThere';",
    "/* export * from '../utils/alsoNotThere'; */",
    "const worker = new URL('../workers/thumb.js', import.meta.url);",
    "export default function Engine() { useState(); glide(); registerAgentViewer(); return isFeatureOn('page-spreads') && worker; }",
    "export async function later() { return import('./Lazy.jsx'); }",
  ].join("\n"));
  write(survey, "src/components/Lazy.jsx", "export const lazy = 1;\n");
  write(survey, "src/utils/glide.js", "export function glide() { return 'https://not-a-comment.example/'; }\n");
  write(survey, "src/styles/reveal.css", ".reveal { opacity: 1; }\n");
  write(survey, "src/workers/thumb.js", "import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';\nexport default pdfjs;\n");
  write(survey, "src/featureFlags.js", "import { supabase } from './supabaseClient';\nexport function isFeatureOn() { return supabase; }\n");
  write(survey, "src/agent/webmcp.js", "export function registerAgentViewer() {}\n");
  write(mirror, "src/featureFlags.js", [
    "export const PINNED_FLAGS = Object.freeze({ 'page-spreads': true });",
    "export function isFeatureOn(key) { return PINNED_FLAGS[key] === true; }",
  ].join("\n"));
  write(mirror, "src/agent/webmcp.js", "export function registerAgentViewer() { return () => {}; }\n");
  write(mirror, "README.md", "mirror\n");
  return { dir, survey, mirror };
}

test("reads static, side-effect, re-export, dynamic and URL imports, never commented ones", () => {
  const imports = readImports([
    "import a, { b as c, d } from './a';",
    "import './side.css';",
    "export { e } from './e.js';",
    "// import x from './comment';",
    "const f = await import('./f.jsx');",
    "const g = new URL('./g.js', import.meta.url);",
    "import * as h from 'pkg';",
  ].join("\n"));
  assert.deepEqual(imports.map((i) => i.spec), ["./a", "./side.css", "./e.js", "./f.jsx", "./g.js", "pkg"]);
  assert.deepEqual(imports[0].names.sort(), ["b", "d", "default"]);
  assert.deepEqual(imports[5].names, ["*"]);
});

test("reads the pinned flag keys as text", () => {
  assert.deepEqual(
    readPinnedFlagKeys("// 'commented': true\nexport const PINNED_FLAGS = Object.freeze({\n  'page-spreads': true,\n  spotlight: false, \"one-look\": true,\n});"),
    ["page-spreads", "spotlight", "one-look"],
  );
});

test("reads a shim's exports", () => {
  assert.deepEqual(
    readExports("export function a() {}\nexport const b = 1;\nconst c = 2;\nexport { c as d };\nexport default a;").sort(),
    ["a", "b", "d", "default"],
  );
});

test("copies the plain files Survey shares with its server, only the named ones", async () => {
  const { dir, survey, mirror } = fixture();
  try {
    const shared = "supabase/functions/_shared/tools.js";
    appendFileSync(path.join(survey, "src/utils/glide.js"), `export { TOOLS } from '../../${shared}';\n`);
    write(survey, shared, "export const TOOLS = ['pen'];\n");
    assert.throws(() => syncMirror(survey, mirror, CONFIG), /Survey plumbing needs a shim/);
    const config = { ...CONFIG, shared: [shared] };
    syncMirror(survey, mirror, config);
    assert.equal(readFileSync(path.join(mirror, shared), "utf8"), "export const TOOLS = ['pen'];\n");
    assert.deepEqual(await verifyMirror(mirror, config), []);
    write(survey, shared, "import { db } from './db.js';\nexport const TOOLS = db;\n");
    write(survey, "supabase/functions/_shared/db.js", "export const db = 1;\n");
    assert.throws(() => syncMirror(survey, mirror, config), /a shared file may import only shared files/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("walks the engine's imports and stops at the shims", () => {
  const { dir, survey } = fixture();
  try {
    const graph = walkGraph(survey, CONFIG);
    assert.deepEqual(graph.problems, []);
    assert.deepEqual(graph.files, [
      "src/components/Engine.jsx",
      "src/components/Lazy.jsx",
      "src/styles/reveal.css",
      "src/utils/glide.js",
      "src/workers/thumb.js",
    ]);
    assert.deepEqual(graph.shims, {
      "src/agent/webmcp.js": ["registerAgentViewer"],
      "src/featureFlags.js": ["isFeatureOn"],
    });
    assert.deepEqual(graph.flagKeys, ["page-spreads"]);
    assert.deepEqual(graph.bareImports, ["pdfjs-dist/legacy/build/pdf.mjs", "react"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a stylesheet brings its fonts, and a missing one stops the sync", () => {
  const { dir, survey } = fixture();
  try {
    write(survey, "src/styles/fonts/hand.woff2", "font");
    write(survey, "src/styles/reveal.css", '@font-face { src: url("./fonts/hand.woff2") format("woff2"); }\n/* url("./fonts/gone.woff2") */\n');
    const graph = walkGraph(survey, CONFIG);
    assert.deepEqual(graph.problems, []);
    assert.ok(graph.files.includes("src/styles/fonts/hand.woff2"));
    write(survey, "src/styles/reveal.css", ".a { mask: url(./fonts/gone.woff2); }\n");
    assert.match(walkGraph(survey, CONFIG).problems.join("\n"), /cannot resolve "\.\/fonts\/gone\.woff2"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("stops on a new package or on Survey plumbing with no shim", () => {
  const { dir, survey } = fixture();
  try {
    appendFileSync(path.join(survey, "src/utils/glide.js"), "import { x } from 'left-pad';\nimport { db } from '../services/supabaseClient.js';\n");
    write(survey, "src/services/supabaseClient.js", "export const db = 1;\n");
    const { problems } = walkGraph(survey, CONFIG);
    assert.ok(problems.some((p) => p.includes('new package import "left-pad"')));
    assert.ok(problems.some((p) => p.includes("src/services/supabaseClient.js: Survey plumbing needs a shim")));
    assert.throws(() => syncMirror(survey, path.join(dir, "mirror"), CONFIG), /sync stopped/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a synced mirror verifies; an edit, a stray file, a missing export or an unpinned flag does not", async () => {
  const { dir, survey, mirror } = fixture();
  try {
    const manifest = syncMirror(survey, mirror, CONFIG);
    assert.equal(Object.keys(manifest.files).length, 5);
    assert.equal(
      readFileSync(path.join(mirror, "src/utils/glide.js"), "utf8"),
      readFileSync(path.join(survey, "src/utils/glide.js"), "utf8"),
    );
    assert.deepEqual(await verifyMirror(mirror, CONFIG), []);
    assert.deepEqual(checkMirror(survey, mirror, CONFIG), []);

    appendFileSync(path.join(mirror, "src/utils/glide.js"), "\n// local tweak\n");
    assert.ok((await verifyMirror(mirror, CONFIG)).some((p) => p.includes("src/utils/glide.js differs")));
    syncMirror(survey, mirror, CONFIG);

    write(mirror, "src/utils/extra.js", "export {};\n");
    assert.ok((await verifyMirror(mirror, CONFIG)).some((p) => p.includes("src/utils/extra.js is not in the manifest")));
    rmSync(path.join(mirror, "src/utils/extra.js"));

    write(mirror, "src/agent/webmcp.js", "export function somethingElse() {}\n");
    assert.ok((await verifyMirror(mirror, CONFIG)).some((p) => p.includes("does not export registerAgentViewer")));
    write(mirror, "src/agent/webmcp.js", "export function registerAgentViewer() {}\n");

    write(mirror, "src/featureFlags.js", "export const PINNED_FLAGS = {};\nexport function isFeatureOn() { return false; }\n");
    assert.ok((await verifyMirror(mirror, CONFIG)).some((p) => p.includes('flag "page-spreads" is not pinned')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--check sees Survey move on", () => {
  const { dir, survey, mirror } = fixture();
  try {
    syncMirror(survey, mirror, CONFIG);
    appendFileSync(path.join(survey, "src/components/Lazy.jsx"), "export const more = 2;\n");
    write(survey, "src/utils/glide.js", "import { n } from './next.js';\nexport function glide() { return n; }\n");
    write(survey, "src/utils/next.js", "export const n = 1;\n");
    const problems = checkMirror(survey, mirror, CONFIG);
    assert.ok(problems.includes("Survey changed src/components/Lazy.jsx"));
    assert.ok(problems.includes("Survey added src/utils/next.js"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
