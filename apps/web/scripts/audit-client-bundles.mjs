import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  auditRouteBundle,
  collectRouteChunks,
  loadClientReferenceManifest,
} from "./client-bundle-audit-lib.mjs";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = join(webRoot, ".next");
// Budgets are roughly 20% above the KAL-350 production-build route-entry
// baselines. Browser-transferred JS (including rendered dynamic boundaries) is
// measured separately in docs/audits/kal-350-cold-client-bundles.md.
const routeConfigs = [
  {
    name: "home",
    routeDir: "page",
    clientManifest: "page_client-reference-manifest.js",
    maxEntryGzipBytes: 220_000,
  },
  {
    name: "auth",
    routeDir: "auth/page",
    clientManifest: "auth/page_client-reference-manifest.js",
    maxEntryGzipBytes: 185_000,
  },
  {
    name: "public-share",
    routeDir: "shared/[token]/page",
    clientManifest: "shared/[token]/page_client-reference-manifest.js",
    maxEntryGzipBytes: 180_000,
  },
  {
    name: "first-viewer-shell",
    routeDir: "walkthroughs/[id]/page",
    clientManifest: "walkthroughs/[id]/page_client-reference-manifest.js",
    // The first response now includes real rails and toolbar controls. Keep
    // the PDF/editor exclusion and a tight budget for that usable chrome.
    maxEntryGzipBytes: 205_000,
  },
];

const buildManifest = JSON.parse(
  await readFile(join(buildDir, "build-manifest.json"), "utf8"),
);
const results = [];

for (const route of routeConfigs) {
  const clientReferenceManifest = await loadClientReferenceManifest(
    join(buildDir, "server/app", route.clientManifest),
  );
  const loadableManifest = JSON.parse(
    await readFile(
      join(buildDir, "server/app", route.routeDir, "react-loadable-manifest.json"),
      "utf8",
    ),
  );
  const chunks = collectRouteChunks({
    buildManifest,
    clientReferenceManifest,
    loadableManifest,
  });
  results.push(
    await auditRouteBundle({
      buildDir,
      routeName: route.name,
      chunks,
      maxEntryGzipBytes: route.maxEntryGzipBytes,
      forbiddenEntryMarkers: ["pdf", "editor", "templateEditor"],
    }),
  );
}

console.table(
  results.map((result) => ({
    route: result.routeName,
    entryChunks: result.entry.files.length,
    entryRawKiB: Math.round(result.entry.rawBytes / 1024),
    entryGzipKiB: Math.round(result.entry.gzipBytes / 1024),
    loadableChunks: result.loadable.files.length,
    loadableGzipKiB: Math.round(result.loadable.gzipBytes / 1024),
    unemittedLoadable: result.loadable.missingFiles.length,
    entryMarkers: result.entry.markerHits
      .map((hit) => hit.marker)
      .filter((marker, index, all) => all.indexOf(marker) === index)
      .join(", ") || "none",
  })),
);

const violations = results.flatMap((result) => result.violations);
if (violations.length > 0) {
  for (const violation of violations) {
    if (violation.kind === "budget") {
      console.error(
        `${violation.routeName}: route-entry gzip ${violation.actualBytes} exceeds ${violation.maxBytes} bytes.`,
      );
    } else {
      console.error(
        `${violation.routeName}: forbidden route-entry ${violation.marker} marker in ${violation.file}.`,
      );
    }
  }
  process.exitCode = 1;
}
