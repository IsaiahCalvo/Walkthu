// Phase 02 — copy the pdf.js worker into apps/web/public/ so react-pdf can load it
// via /pdf.worker.min.mjs (sidesteps the Turbopack bundler-resolution bug; see
// https://github.com/wojtekmaj/react-pdf/issues/1856 — closed-as-not-planned, so
// hosting from public/ is the long-term fix).
//
// Resolves pdfjs-dist via createRequire so it works under npm workspace hoisting
// (root node_modules) AND under non-hoisted layouts (apps/web/node_modules).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, "..");

let src;
try {
  const pdfjsPkg = require.resolve("pdfjs-dist/package.json");
  src = path.join(path.dirname(pdfjsPkg), "build", "pdf.worker.min.mjs");
} catch (err) {
  console.error("[pdf-worker] could not resolve pdfjs-dist:", err.message);
  console.error("[pdf-worker] run `npm install` first.");
  process.exit(1);
}

const dst = path.join(webRoot, "public", "pdf.worker.min.mjs");

if (!fs.existsSync(src)) {
  console.error("[pdf-worker] source missing:", src);
  console.error("[pdf-worker] run `npm install` first.");
  process.exit(1);
}

fs.mkdirSync(path.dirname(dst), { recursive: true });
fs.copyFileSync(src, dst);
console.log("[pdf-worker] copied to", dst);
