// pdf.js 6.4 for Survey's page engine (vendor/survey-viewer, KAL-953), as
// Survey builds it (Survey scripts/vite-pdfjs-assets.mjs):
//   - emits pdf.js's own asset folders (image decoders, standard fonts,
//     CMaps, ICC profiles) as assets/pdfjs-<version>/..., next to the worker,
//     where the engine's pdfjsAssets.js looks for them. Without them pdf.js
//     leaves JPEG 2000 / JBIG2 images (scanned drawings) off the page;
//   - puts a Promise.withResolvers polyfill in front of pdf.js and its
//     worker: 6.4's legacy build dropped it, and Chrome before 119 (older
//     Android system WebViews) has none, so every PDF failed to open there.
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

const PDFJS_MODULE = /[\\/](legacy[\\/])?build[\\/]pdf(\.worker)?(\.min)?\.mjs$/;
const PDFJS_WORKER_ASSET = /(^|\/)pdf\.worker(\.min)?-[^/]*\.m?js$/;
const toPosix = (file) => file.split(path.sep).join("/");

/** The directory of the app's own pdfjs-dist (6.4), as the engine resolves it. */
export function surveyPdfjsRoot(fromDir) {
  return path.dirname(require.resolve("pdfjs-dist/package.json", { paths: [fromDir] }));
}

/** Only the 6.4 copy: react-pdf's 5.4 still ships its own polyfills. */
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
      return { code: PROMISE_WITH_RESOLVERS_POLYFILL + code, map: null };
    },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "asset" || !PDFJS_WORKER_ASSET.test(file.fileName)) continue;
        const source = typeof file.source === "string" ? file.source : Buffer.from(file.source).toString("utf8");
        // The worker emitted for 6.4 names its version; react-pdf's 5.4 is left as it is.
        if (!source.includes(versionMark) || source.startsWith(PROMISE_WITH_RESOLVERS_POLYFILL)) continue;
        file.source = PROMISE_WITH_RESOLVERS_POLYFILL + source;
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
