import { expect, it, vi } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import * as pdfjsV5 from "pdfjs-dist-v5/legacy/build/pdf.mjs";
import { askAgainForPdfReader } from "./pdf-reader";

type Lib = { GlobalWorkerOptions: { workerSrc: string }; PDFWorker: unknown };
const reader = (lib: Lib) => (lib.PDFWorker as { _setupFakeWorkerGlobal: Promise<unknown> })._setupFakeWorkerGlobal;

it.each([["Survey's page engine", pdfjs], ["react-pdf", pdfjsV5]])("asks for %s's reader again after a failed load, and keeps one that loaded", async (_name, module) => {
  const lib = module as unknown as Lib;
  const answers = [() => Promise.reject(new TypeError("Failed to fetch")), () => Promise.resolve({ WorkerMessageHandler: "reader" })];
  const load = vi.fn<(src: string) => Promise<{ WorkerMessageHandler: unknown }>>(() => answers.shift()!());
  lib.GlobalWorkerOptions.workerSrc = "/reader.mjs";
  askAgainForPdfReader(lib, load);
  askAgainForPdfReader(lib, load);
  await expect(reader(lib)).rejects.toThrow("Failed to fetch");
  await expect(reader(lib)).resolves.toBe("reader");
  await expect(reader(lib)).resolves.toBe("reader");
  expect(load.mock.calls.map(([src]) => src)).toEqual(["/reader.mjs", "/reader.mjs?again=1"]);
});

it("leaves a stand-in with no reader alone", () => {
  expect(() => askAgainForPdfReader({ GlobalWorkerOptions: { workerSrc: "" } })).not.toThrow();
});
