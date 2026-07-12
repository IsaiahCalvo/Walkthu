import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const nextDir = path.resolve(".next");
const buildManifestPath = path.join(nextDir, "build-manifest.json");
const appPathsManifestPath = path.join(
  nextDir,
  "server/app-paths-manifest.json",
);
const targets = [
  {
    label: "home",
    route: "/",
    maxEntryBytes: 180_000,
  },
  {
    label: "walkthrough",
    route: "/walkthroughs/[id]",
    maxEntryBytes: 180_000,
  },
];

const heavyMarkerGroups = {
  pdf: ["react-pdf", "pdfjs-dist", "PDFWorker", "pdf.worker"],
  editor: ["@tiptap", "prosemirror", "ProseMirror"],
  templateEditor: [
    "Adjust icon",
    "Node appearance",
    "Name your template",
    "No pending shares",
  ],
};

function readText(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function loadRscManifest(filePath) {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(readText(filePath), sandbox, {
    filename: filePath,
    timeout: 1000,
  });
  return sandbox.__RSC_MANIFEST;
}

function normalizeChunk(chunkPath) {
  return chunkPath.replace(/^\/_next\//, "");
}

function routeEntryChunks(manifest) {
  const routeManifest = Object.values(manifest)[0];
  const chunks = new Set();
  for (const entryChunks of Object.values(routeManifest.entryJSFiles ?? {})) {
    for (const chunk of entryChunks) chunks.add(normalizeChunk(chunk));
  }

  if (chunks.size > 0) return [...chunks];

  for (const ref of Object.values(routeManifest.clientModules ?? {})) {
    for (const chunk of ref.chunks ?? []) chunks.add(normalizeChunk(chunk));
  }
  return [...chunks];
}

function chunkInfo(chunkPath) {
  const absolutePath = path.join(nextDir, chunkPath);
  const source = readText(absolutePath);
  const hits = Object.entries(heavyMarkerGroups)
    .filter(([, markers]) => markers.some((marker) => source.includes(marker)))
    .map(([name]) => name);
  return {
    path: chunkPath,
    bytes: fs.statSync(absolutePath).size,
    hits,
  };
}

function allBuiltChunks() {
  const staticChunksDir = path.join(nextDir, "static/chunks");
  return fs
    .readdirSync(staticChunksDir)
    .filter((name) => name.endsWith(".js"))
    .map((name) => `static/chunks/${name}`);
}

function assertBuildExists() {
  if (
    !fs.existsSync(buildManifestPath) ||
    !fs.existsSync(appPathsManifestPath)
  ) {
    throw new Error("Missing .next build output. Run `npm run build` first.");
  }
}

function clientReferenceManifestPath(route) {
  const appPaths = JSON.parse(readText(appPathsManifestPath));
  const entry = Object.entries(appPaths).find(([appPath]) => {
    const publicPath = appPath
      .replace(/\/\([^/]+\)/g, "")
      .replace(/\/page$/, "") || "/";
    return publicPath === route;
  });
  if (!entry) return null;

  return path.join(
    nextDir,
    "server",
    entry[1].replace(/\.js$/, "_client-reference-manifest.js"),
  );
}

function rootMainChunks() {
  const buildManifest = JSON.parse(readText(buildManifestPath));
  return buildManifest.rootMainFiles ?? [];
}

function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

assertBuildExists();

const initialChunksByTarget = new Map();
const failures = [];

for (const target of targets) {
  const manifestPath = clientReferenceManifestPath(target.route);
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    failures.push(`${target.label}: missing client manifest for ${target.route}`);
    continue;
  }

  const manifest = loadRscManifest(manifestPath);
  const chunks = routeEntryChunks(manifest);
  const infos = chunks.map(chunkInfo);
  const totalBytes = infos.reduce((sum, info) => sum + info.bytes, 0);
  initialChunksByTarget.set(target.label, new Set(chunks));

  console.log(
    `${target.label}: ${chunks.length} entry chunks, ${formatBytes(totalBytes)}`,
  );
  for (const info of infos) {
    if (info.hits.length > 0) {
      failures.push(
        `${target.label}: ${info.path} includes ${info.hits.join(", ")}`,
      );
    }
  }
  if (totalBytes > target.maxEntryBytes) {
    failures.push(
      `${target.label}: entry JS ${formatBytes(totalBytes)} exceeds ${formatBytes(target.maxEntryBytes)}`,
    );
  }
}

const rootInfos = rootMainChunks().map(chunkInfo);
const rootHeavy = rootInfos.filter((info) => info.hits.length > 0);
if (rootHeavy.length > 0) {
  for (const info of rootHeavy) {
    failures.push(`root: ${info.path} includes ${info.hits.join(", ")}`);
  }
}

const initialChunks = new Set([
  ...rootInfos.map((info) => info.path),
  ...[...initialChunksByTarget.values()].flatMap((set) => [...set]),
]);
const deferredHeavy = allBuiltChunks()
  .filter((chunk) => !initialChunks.has(chunk))
  .map(chunkInfo)
  .filter((info) => info.hits.length > 0)
  .sort((a, b) => b.bytes - a.bytes);

if (deferredHeavy.length > 0) {
  console.log("deferred heavy chunks:");
  for (const info of deferredHeavy) {
    console.log(
      `  ${info.path} ${formatBytes(info.bytes)} ${info.hits.join(", ")}`,
    );
  }
}

if (failures.length > 0) {
  console.error("bundle audit failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
}
