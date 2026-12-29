// pdf.js 6.4 for Survey's page engine (vendor/survey-viewer, KAL-953), as
// Survey builds it (Survey scripts/vite-pdfjs-assets.mjs):
//   - emits pdf.js's own asset folders (image decoders, standard fonts,
//     CMaps, ICC profiles) as assets/pdfjs-<version>/..., next to the worker,
//     where the engine's pdfjsAssets.js looks for them. Without them pdf.js
//     leaves JPEG 2000 / JBIG2 images (scanned drawings) off the page;
//   - puts a Promise.withResolvers polyfill in front of pdf.js and its
//     worker: 6.4's legacy build dropped it, and Chrome before 119 (older
//     Android system WebViews) has none, so every PDF failed to open there;
//   - and an ArrayBuffer.transferToFixedLength one, without which words are
//     missing before Chrome 114.
// react-pdf's pdf.js (5.4, `pdfjs-dist-v5`) keeps its own public/ assets.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const DIRS = ["wasm", "standard_fonts", "cmaps", "iccs"];
// quickjs-eval is pdf.js's sandbox for PDF JavaScript, which stays off
// (isEvalSupported: false); licence files are not served.
const SKIP = /^(quickjs|LICENSE)/;

export const PROMISE_WITH_RESOLVERS_POLYFILL = `if (typeof Promise.withResolvers !== 'function') {
  Object.defineProperty(Promise, 'withResolvers', {
    configurable: true,
    writable: true,
    value: function withResolvers() {
      let resolve;
      let reject;
      const promise = new this((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    },
  });
}
`;

// Every page's words go to the page through ArrayBuffer.transferToFixedLength
// (Chrome 114, Safari 17.4), and pdf.js has no stand-in for it. Without it the
// worker gives up on the page at the first font and says nothing: the page
// opens with its words, and all that is drawn after them, missing. A copy is
// enough here, as pdf.js drops the old buffer. KAL-978, 2026-12-29.
export const TRANSFER_TO_FIXED_LENGTH_POLYFILL = `if (typeof ArrayBuffer.prototype.transferToFixedLength !== 'function') {
  Object.defineProperty(ArrayBuffer.prototype, 'transferToFixedLength', {
    configurable: true,
    writable: true,
    value: function transferToFixedLength(newLength) {
      const length = newLength === undefined ? this.byteLength : Number(newLength);
      const copy = new Uint8Array(length);
      copy.set(new Uint8Array(this, 0, Math.min(length, this.byteLength)));
      return copy.buffer;
    },
  });
}
`;

export const PDFJS_POLYFILLS = PROMISE_WITH_RESOLVERS_POLYFILL + TRANSFER_TO_FIXED_LENGTH_POLYFILL;

const PDFJS_MODULE = /[\\/](legacy[\\/])?build[\\/]pdf(\.worker)?(\.min)?\.mjs$/;
const PDFJS_WORKER_ASSET = /(^|\/)pdf\.worker(\.min)?-[^/]*\.m?js$/;
const toPosix = (file) => file.split(path.sep).join("/");

/** The directory of the app's own pdfjs-dist (6.4), as the engine resolves it. */
export function surveyPdfjsRoot(fromDir) {
  return path.dirname(require.resolve("pdfjs-dist/package.json", { paths: [fromDir] }));
}

/** Only the 6.4 copy: 5.4's legacy build has its own (reactPdfLegacyPlugin). */
export function surveyPdfjsPolyfillPlugin(fromDir) {
  const pkgDir = surveyPdfjsRoot(fromDir);
  const root = `${toPosix(pkgDir)}/`;
  const { version } = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"));
  const versionMark = `"${version}"`;
  return {
    name: "survey-pdfjs-promise-with-resolvers",
    transform(code, id) {
      const file = toPosix(id.split("?")[0]);
      if (!file.startsWith(root) || !PDFJS_MODULE.test(file)) return null;
      return { code: PDFJS_POLYFILLS + code, map: null };
    },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "asset" || !PDFJS_WORKER_ASSET.test(file.fileName)) continue;
        const source = typeof file.source === "string" ? file.source : Buffer.from(file.source).toString("utf8");
        // The worker emitted for 6.4 names its version; react-pdf's 5.4 is left as it is.
        if (!source.includes(versionMark) || source.startsWith(PDFJS_POLYFILLS)) continue;
        file.source = PDFJS_POLYFILLS + source;
      }
    },
  };
}

export function surveyPdfjsAssetFoldersPlugin(fromDir) {
  const pkgDir = surveyPdfjsRoot(fromDir);
  const { version } = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8"));
  return {
    name: "survey-pdfjs-assets",
    apply: "build",
    generateBundle() {
      for (const dir of DIRS) {
        const from = path.join(pkgDir, dir);
        if (!fs.existsSync(from)) continue;
        for (const name of fs.readdirSync(from)) {
          if (SKIP.test(name)) continue;
          this.emitFile({
            type: "asset",
            fileName: `assets/pdfjs-${version}/${dir}/${name}`,
            source: fs.readFileSync(path.join(from, name)),
          });
        }
      }
    },
  };
}

export function surveyPdfjsPlugins(fromDir) {
  return [surveyPdfjsAssetFoldersPlugin(fromDir), surveyPdfjsPolyfillPlugin(fromDir)];
}

/**
 * react-pdf imports pdf.js 5.4's plain build, which throws before Chrome 126
 * and Safari 18 (URL.parse, Promise.withResolvers). The legacy build is the
 * same engine with stand-ins for those. Its worker is picked the same way in
 * src/lib/pdfjs-assets.ts (KAL-978).
 */
export function reactPdfLegacyPlugin(fromDir) {
  const reactPdfRoot = path.dirname(require.resolve("react-pdf/package.json", { paths: [fromDir] }));
  const pdfjsRoot = path.dirname(require.resolve("pdfjs-dist/package.json", { paths: [reactPdfRoot] }));
  const importerRoot = `${toPosix(reactPdfRoot)}/`;
  const legacy = path.join(pdfjsRoot, "legacy/build/pdf.mjs");
  return {
    name: "react-pdf-legacy-pdfjs",
    enforce: "pre",
    resolveId(source, importer) {
      if (source !== "pdfjs-dist" || !importer) return null;
      return toPosix(importer.split("?")[0]).startsWith(importerRoot) ? legacy : null;
    },
  };
}
