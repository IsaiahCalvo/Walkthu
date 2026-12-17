import { beforeEach, expect, it, vi } from "vitest";

vi.mock("expo-file-system/legacy", () => ({ documentDirectory: "docs/", FileSystemSessionType: { FOREGROUND: 1 } }));
vi.mock("@/features/capture/pdfDocument", () => ({ openPdf: vi.fn() }));
vi.mock("./planImage", () => ({ planImageUri: vi.fn() }));

const { MAX_ENGINE_PDF_BYTES, planSource, sourcePdfPath } = await import("./planSource");

function deps(files: Map<string, number>, overrides: Partial<Parameters<typeof planSource>[1]> = {}) {
  return {
    documentDirectory: "docs/",
    getInfo: async (path: string) => ({ exists: files.has(path), size: files.get(path) }),
    makeDir: vi.fn(async () => undefined),
    readDir: async (folder: string) =>
      [...files.keys()].filter((path) => path.startsWith(folder)).map((path) => path.slice(folder.length)),
    download: vi.fn(async (_url: string, path: string) => {
      files.set(path, 1000);
      return { status: 200 };
    }),
    move: async (from: string, to: string) => {
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    remove: vi.fn(async (path: string) => {
      files.delete(path);
    }),
    signedPdf: vi.fn(async () => ({ url: "https://storage/signed.pdf" })),
    photoUri: vi.fn(async () => "docs/plans/p/first.jpg"),
    ...overrides,
  };
}

const scope = { userId: "u", walkthroughId: "w", floorId: "floor-1", assetId: "asset-2", photo: false };
let files: Map<string, number>;
beforeEach(() => {
  files = new Map();
});

it("reads a floor's PDF from the phone once it is kept there", async () => {
  const target = sourcePdfPath("docs/", "floor-1", "asset-2");
  files.set(target, 5000);
  const d = deps(files);
  await expect(planSource(scope, d)).resolves.toEqual({ kind: "pdf", url: target, local: true });
  expect(d.signedPdf).not.toHaveBeenCalled();
});

it("keeps the PDF on the phone the first time, and drops an older revision's", async () => {
  files.set("docs/plans/floor-1/source-asset-1.pdf", 10);
  files.set("docs/plans/floor-1/page-1.jpg", 10);
  const d = deps(files);
  const source = await planSource(scope, d);
  expect(source).toEqual({ kind: "pdf", url: "docs/plans/floor-1/source-asset-2.pdf", local: true });
  expect(files.has("docs/plans/floor-1/source-asset-1.pdf")).toBe(false);
  expect(files.has("docs/plans/floor-1/page-1.jpg")).toBe(true);
  expect(files.has("docs/plans/floor-1/source-asset-2.pdf.download")).toBe(false);
});

it("streams from the link when the copy can't be kept, and says why with no signal", async () => {
  const failing = deps(files, { download: vi.fn(async () => ({ status: 500 })) });
  await expect(planSource(scope, failing)).resolves.toEqual({ kind: "pdf", url: "https://storage/signed.pdf", local: false });
  const offline = deps(files, {
    signedPdf: vi.fn(async () => {
      throw new Error("Couldn’t open the plan. Check your connection and access.");
    }),
  });
  await expect(planSource(scope, offline)).resolves.toEqual({
    kind: "none",
    reason: "Couldn’t open the plan. Check your connection and access.",
  });
});

it("leaves a PDF too large for the engine to the native plan screen", async () => {
  files.set(sourcePdfPath("docs/", "floor-1", "asset-2"), MAX_ENGINE_PDF_BYTES + 1);
  await expect(planSource(scope, deps(files))).resolves.toEqual({ kind: "none", reason: "too-large" });
  const big = new Map<string, number>();
  const d = deps(big, {
    download: vi.fn(async (_url: string, path: string) => {
      big.set(path, MAX_ENGINE_PDF_BYTES + 1);
      return { status: 200 };
    }),
  });
  await expect(planSource(scope, d)).resolves.toEqual({ kind: "none", reason: "too-large" });
  expect([...big.keys()]).toEqual([]);
});

it("shows a photo floor's picture, and refuses odd ids", async () => {
  await expect(planSource({ ...scope, photo: true }, deps(files))).resolves.toEqual({
    kind: "image",
    url: "docs/plans/p/first.jpg",
  });
  await expect(planSource({ ...scope, floorId: "../x" }, deps(files))).resolves.toMatchObject({ kind: "none" });
});
