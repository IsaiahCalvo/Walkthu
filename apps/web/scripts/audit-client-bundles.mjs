import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(webRoot, "dist");
const manifestPath = join(distDir, ".vite", "manifest.json");

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const entry = Object.values(manifest).find((item) => item && item.isEntry);

if (!entry) {
  console.error("Vite manifest has no entry chunk.");
  process.exit(1);
}

const entryFiles = new Set([entry.file]);
for (const imp of entry.imports ?? []) {
  const target = manifest[imp];
  if (target?.file) entryFiles.add(target.file);
}

let entryRawBytes = 0;
let entryGzipBytes = 0;
for (const file of entryFiles) {
  const buf = await readFile(join(distDir, file));
  entryRawBytes += buf.byteLength;
  entryGzipBytes += gzipSync(buf).byteLength;
}

// Ensure no server-only secrets/modules leaked into the client dist/assets bundle.
const assetsDir = join(distDir, "assets");
const jsAssets = (await readdir(assetsDir)).filter((name) => name.endsWith(".js"));
const forbiddenServerMarkers = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "R2_SECRET_ACCESS_KEY",
  "OPENAI_API_KEY",
  "DEEPGRAM_API_KEY",
];

const leaked = [];
for (const file of jsAssets) {
  const content = await readFile(join(assetsDir, file), "utf8");
  for (const marker of forbiddenServerMarkers) {
    if (content.includes(marker)) {
      leaked.push({ file, marker });
    }
  }
}

console.table([
  {
    target: "vite-spa-entry",
    entryChunks: entryFiles.size,
    entryRawKiB: Math.round(entryRawBytes / 1024),
    entryGzipKiB: Math.round(entryGzipBytes / 1024),
    totalJsChunks: jsAssets.length,
    serverSecretLeaks: leaked.length,
  },
]);

if (leaked.length > 0) {
  for (const item of leaked) {
    console.error(`Client bundle leak: ${item.marker} found in dist/assets/${item.file}`);
  }
  process.exitCode = 1;
}
