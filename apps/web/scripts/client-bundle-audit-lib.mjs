import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { gzipSync } from "node:zlib";

const HEAVY_MARKERS = {
  editor: /(?:ProseMirror|@tiptap|tiptap)/i,
  pdf: /(?:GlobalWorkerOptions|PDFWorker|pdf\.worker|pdfjs|react-pdf)/i,
  templateEditor: /(?:Node set to icon only|Create new template|TemplateEditor)/i,
};

function normalizeChunkPath(file) {
  return file.replace(/^\/?_next\//, "").replace(/^\//, "");
}

function unique(values) {
  return [...new Set(values)];
}

export async function loadClientReferenceManifest(manifestPath) {
  const source = await readFile(manifestPath, "utf8");
  const context = { globalThis: {} };
  runInNewContext(source, context, { filename: manifestPath });
  const manifests = Object.values(context.globalThis.__RSC_MANIFEST ?? {});
  if (manifests.length !== 1) {
    throw new Error(`Expected one route manifest in ${manifestPath}.`);
  }
  return JSON.parse(JSON.stringify(manifests[0]));
}

export function collectRouteChunks({
  buildManifest,
  clientReferenceManifest,
  loadableManifest,
}) {
  const entry = unique([
    ...(buildManifest.rootMainFiles ?? []),
    ...Object.values(clientReferenceManifest.entryJSFiles ?? {}).flat(),
  ]
    .filter((file) => file.endsWith(".js"))
    .map(normalizeChunkPath));
  const entrySet = new Set(entry);
  const loadable = unique(
    Object.values(loadableManifest ?? {})
      .flatMap((entry) => entry.files ?? [])
      .filter((file) => file.endsWith(".js"))
      .map(normalizeChunkPath)
      .filter((file) => !entrySet.has(file)),
  );
  return { entry, loadable };
}

async function inspectFiles(buildDir, files, { allowMissing = false } = {}) {
  const inspected = await Promise.all(
    files.map(async (file) => {
      let source;
      try {
        source = await readFile(join(buildDir, file));
      } catch (error) {
        if (allowMissing && error?.code === "ENOENT") {
          return { file, missing: true };
        }
        throw error;
      }
      const text = source.toString("utf8");
      const markers = Object.entries(HEAVY_MARKERS)
        .filter(([, pattern]) => pattern.test(text))
        .map(([marker]) => marker)
        .sort();
      return {
        file,
        rawBytes: source.byteLength,
        gzipBytes: gzipSync(source).byteLength,
        markers,
      };
    }),
  );
  const details = inspected.filter((file) => !file.missing);
  return {
    files: details,
    missingFiles: inspected
      .filter((file) => file.missing)
      .map((file) => file.file),
    rawBytes: details.reduce((sum, file) => sum + file.rawBytes, 0),
    gzipBytes: details.reduce((sum, file) => sum + file.gzipBytes, 0),
    markerHits: details
      .flatMap((file) =>
        file.markers.map((marker) => ({ file: file.file, marker })),
      )
      .sort((a, b) =>
        a.marker.localeCompare(b.marker) || a.file.localeCompare(b.file),
      ),
  };
}

export async function auditRouteBundle({
  buildDir,
  routeName,
  chunks,
  maxEntryGzipBytes,
  forbiddenEntryMarkers = [],
}) {
  const entry = await inspectFiles(buildDir, chunks.entry);
  // Turbopack can leave zero-output dynamic group entries in this manifest.
  // They are not browser-transferable files, so report but do not size them.
  const loadable = await inspectFiles(buildDir, chunks.loadable, {
    allowMissing: true,
  });
  const violations = [];
  if (entry.gzipBytes > maxEntryGzipBytes) {
    violations.push({
      kind: "budget",
      routeName,
      actualBytes: entry.gzipBytes,
      maxBytes: maxEntryGzipBytes,
    });
  }
  const forbidden = new Set(forbiddenEntryMarkers);
  for (const hit of entry.markerHits) {
    if (forbidden.has(hit.marker)) {
      violations.push({ kind: "marker", routeName, ...hit });
    }
  }
  return { routeName, entry, loadable, violations };
}
