import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  auditRouteBundle,
  collectRouteChunks,
  loadClientReferenceManifest,
} from "./client-bundle-audit-lib.mjs";

async function createBuildFixture() {
  const buildDir = await mkdtemp(join(tmpdir(), "walkthrough-bundle-audit-"));
  const chunksDir = join(buildDir, "static", "chunks");
  await mkdir(chunksDir, { recursive: true });
  await writeFile(
    join(buildDir, "build-manifest.json"),
    JSON.stringify({ rootMainFiles: ["static/chunks/runtime.js"] }),
  );
  await writeFile(join(chunksDir, "runtime.js"), "runtime();");
  await writeFile(
    join(chunksDir, "route.js"),
    "GlobalWorkerOptions; ProseMirror; Node set to icon only;",
  );
  await writeFile(join(chunksDir, "deferred.js"), "GlobalWorkerOptions;");
  return buildDir;
}

test("classifies route entries separately from manifest-declared loadable chunks", async (t) => {
  const buildDir = await createBuildFixture();
  t.after(() => rm(buildDir, { recursive: true, force: true }));

  const chunks = collectRouteChunks({
    buildManifest: { rootMainFiles: ["static/chunks/runtime.js"] },
    clientReferenceManifest: {
      entryJSFiles: {
        "[project]/apps/web/src/app/layout": ["static/chunks/runtime.js"],
        "[project]/apps/web/src/app/page": ["static/chunks/route.js"],
      },
      clientModules: {
        deferred: { chunks: ["/_next/static/chunks/deferred.js"] },
      },
    },
    loadableManifest: {
      deferred: { files: ["static/chunks/deferred.js"] },
    },
  });

  assert.deepEqual(chunks.entry, [
    "static/chunks/runtime.js",
    "static/chunks/route.js",
  ]);
  assert.deepEqual(chunks.loadable, ["static/chunks/deferred.js"]);
});

test("reports raw/gzip sizes and only blocks heavy markers in route entries", async (t) => {
  const buildDir = await createBuildFixture();
  t.after(() => rm(buildDir, { recursive: true, force: true }));

  const result = await auditRouteBundle({
    buildDir,
    routeName: "home",
    chunks: {
      entry: ["static/chunks/runtime.js", "static/chunks/route.js"],
      loadable: ["static/chunks/deferred.js"],
    },
    maxEntryGzipBytes: 1,
    forbiddenEntryMarkers: ["pdf", "editor", "templateEditor"],
  });

  assert.equal(result.entry.rawBytes, 66);
  assert.ok(result.entry.gzipBytes > 0);
  assert.equal(result.loadable.files.length, 1);
  assert.deepEqual(
    result.entry.markerHits.map((hit) => hit.marker),
    ["editor", "pdf", "templateEditor"],
  );
  assert.deepEqual(
    result.violations.map((violation) => violation.kind),
    ["budget", "marker", "marker", "marker"],
  );
});

test("reports compiler-only loadable entries without sizing them as transferred JS", async (t) => {
  const buildDir = await createBuildFixture();
  t.after(() => rm(buildDir, { recursive: true, force: true }));

  const result = await auditRouteBundle({
    buildDir,
    routeName: "public-share",
    chunks: {
      entry: ["static/chunks/runtime.js"],
      loadable: [
        "static/chunks/deferred.js",
        "static/chunks/not-emitted.js",
      ],
    },
    maxEntryGzipBytes: 100_000,
  });

  assert.deepEqual(result.loadable.missingFiles, [
    "static/chunks/not-emitted.js",
  ]);
  assert.deepEqual(
    result.loadable.files.map((file) => file.file),
    ["static/chunks/deferred.js"],
  );
});

test("loads the route-specific RSC manifest without treating every client module as initial", async (t) => {
  const buildDir = await createBuildFixture();
  t.after(() => rm(buildDir, { recursive: true, force: true }));
  const manifestPath = join(buildDir, "page_client-reference-manifest.js");
  await writeFile(
    manifestPath,
    `globalThis.__RSC_MANIFEST = {"/page":{"entryJSFiles":{"page":["static/chunks/route.js"]},"clientModules":{"deferred":{"chunks":["static/chunks/deferred.js"]}}}};`,
  );

  const manifest = await loadClientReferenceManifest(manifestPath);

  assert.deepEqual(manifest.entryJSFiles, {
    page: ["static/chunks/route.js"],
  });
});
