import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import {
  PDFJS_POLYFILLS,
  reactPdfLegacyPlugin,
  surveyPdfjsPolyfillPlugin,
  surveyPdfjsRoot,
} from "../../scripts/vite-survey-pdfjs.mjs";
import { pdfWorkerUrl } from "./pdfjs-assets";

// KAL-978: pdf.js 6.4 hands every font to the page through
// ArrayBuffer.transferToFixedLength (Chrome 114, Safari 17.4). A browser
// without it opened the page with its words missing and said nothing. Survey's
// tests/pdfjsOldWebView.test.mjs draws a real PDF without it; this one checks
// that Walkthru puts the same stand-in in front of pdf.js and its worker.
const proto = ArrayBuffer.prototype as unknown as Record<string, unknown>;
const real = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "transferToFixedLength");

afterEach(() => {
  delete proto.transferToFixedLength;
  if (real) Object.defineProperty(ArrayBuffer.prototype, "transferToFixedLength", real);
});

it("gives an old browser a working transferToFixedLength", () => {
  delete proto.transferToFixedLength;
  new Function(PDFJS_POLYFILLS)();
  const cut = (new Uint8Array([1, 2, 3, 4]).buffer as unknown as { transferToFixedLength(n?: number): ArrayBuffer });
  expect([...new Uint8Array(cut.transferToFixedLength(2))]).toEqual([1, 2]);
  expect([...new Uint8Array(cut.transferToFixedLength(6))]).toEqual([1, 2, 3, 4, 0, 0]);
  expect(cut.transferToFixedLength().byteLength).toBe(4);
});

it("puts the stand-ins in front of pdf.js 6.4 and its worker", () => {
  const plugin = surveyPdfjsPolyfillPlugin(process.cwd()) as unknown as {
    transform(code: string, id: string): { code: string } | null;
  };
  for (const name of ["pdf.mjs", "pdf.worker.mjs"]) {
    const out = plugin.transform("/*pdfjs*/", `${surveyPdfjsRoot(process.cwd())}/legacy/build/${name}`);
    expect(out?.code).toBe(`${PDFJS_POLYFILLS}/*pdfjs*/`);
  }
});

it("gives react-pdf the pdf.js 5.4 build for older browsers, page and worker alike", () => {
  const require = createRequire(import.meta.url);
  const reactPdf = dirname(require.resolve("react-pdf/package.json"));
  const plugin = reactPdfLegacyPlugin(process.cwd()) as unknown as {
    resolveId(source: string, importer?: string): string | null;
  };
  const pdfjs5 = dirname(require.resolve("pdfjs-dist/package.json", { paths: [reactPdf] }));
  expect(plugin.resolveId("pdfjs-dist", join(reactPdf, "dist/index.js"))).toBe(join(pdfjs5, "legacy/build/pdf.mjs"));
  // The app's own import is Survey's engine's 6.4, which stays as it is.
  expect(plugin.resolveId("pdfjs-dist", join(process.cwd(), "src/main.tsx"))).toBeNull();
  expect(pdfWorkerUrl).toContain("legacy/build/pdf.worker.min.mjs");
});
