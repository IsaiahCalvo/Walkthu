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

// Keep native redaction's WASM and JS ABI on the same installed version.
const pdfiumSource = require.resolve("@embedpdf/pdfium/pdfium.wasm");
const pdfiumTarget = path.join(webRoot, "public", "embedpdf", "pdfium.wasm");
fs.mkdirSync(path.dirname(pdfiumTarget), { recursive: true });
fs.copyFileSync(pdfiumSource, pdfiumTarget);
console.log("[pdf-worker] copied PDFium to", pdfiumTarget);

// These lazy browser tools load only same-origin assets from the installed ABI.
const toolsTarget=path.join(webRoot,"public","pdf-tools");
fs.mkdirSync(toolsTarget,{recursive:true});
for(const [modulePath,fileName] of [
 ["@neslinesli93/qpdf-wasm/dist/qpdf.wasm","qpdf.wasm"],
 ["tesseract.js/dist/worker.min.js","worker.min.js"],
 ["tesseract.js-core/tesseract-core-lstm.wasm.js","tesseract-core-lstm.wasm.js"],
 ["tesseract.js-core/tesseract-core-lstm.wasm","tesseract-core-lstm.wasm"],
])fs.copyFileSync(require.resolve(modulePath),path.join(toolsTarget,fileName));

// The universal qpdf factory contains Node-only imports. Load its browser
// branch as a same-origin script so the app bundler never resolves those.
const qpdfJs=fs.readFileSync(require.resolve("@neslinesli93/qpdf-wasm"),"utf8");
fs.writeFileSync(path.join(toolsTarget,"qpdf.js"),"(function(){\n"+qpdfJs+"\n;globalThis.WalkthruQpdf=Module;})();\n");
