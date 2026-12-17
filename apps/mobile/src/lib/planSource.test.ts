import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system/legacy", () => ({ documentDirectory: "docs/", FileSystemSessionType: { FOREGROUND: 1 } }));
vi.mock("@/features/capture/pdfDocument", () => ({ openPdf: vi.fn() }));
vi.mock("./planImage", () => ({ planImageUri: vi.fn() }));

const { DownloadStopped, MAX_ENGINE_PDF_BYTES, downloadWithin, planSource, sourcePdfPath } = await import("./planSource");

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
    copy: async (from: string, to: string) => {
      files.set(to, files.get(from) ?? 1);
    },
    remove: vi.fn(async (path: string) => {
      files.delete(path);
    }),
    signedPdf: vi.fn(async () => ({ url: "https://storage/signed.pdf" })),
    photoUri: vi.fn(async () => "docs/plans/floor-1/first.jpg"),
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

it("keeps the PDF on the phone the first time, under the page's own folder, and drops an older revision's", async () => {
  const root = "docs/phone-plan-root/plans/floor-1/";
  files.set(`${root}source-asset-1.pdf`, 10);
  files.set("docs/plans/floor-1/page-1.jpg", 10);
  const d = deps(files);
  const source = await planSource(scope, d);
  expect(source).toEqual({ kind: "pdf", url: `${root}source-asset-2.pdf`, local: true });
  expect(files.has(`${root}source-asset-1.pdf`)).toBe(false);
  // Native's own page pictures stay where they are.
  expect(files.has("docs/plans/floor-1/page-1.jpg")).toBe(true);
  expect(files.has(`${root}source-asset-2.pdf.download`)).toBe(false);
  expect(d.download).toHaveBeenCalledWith("https://storage/signed.pdf", `${root}source-asset-2.pdf.download`, {
    maxBytes: MAX_ENGINE_PDF_BYTES,
    stallMs: 10_000,
    timeoutMs: 45_000,
  });
});

it("moves a PDF kept beside native's pictures (before the page had its own folder) and clears older ones", async () => {
  files.set("docs/plans/floor-1/source-asset-2.pdf", 4000);
  files.set("docs/plans/floor-1/source-asset-1.pdf", 10);
  files.set("docs/plans/floor-1/page-1.jpg", 10);
  const d = deps(files);
  await expect(planSource(scope, d)).resolves.toEqual({
    kind: "pdf",
    url: "docs/phone-plan-root/plans/floor-1/source-asset-2.pdf",
    local: true,
  });
  expect(files.get("docs/phone-plan-root/plans/floor-1/source-asset-2.pdf")).toBe(4000);
  expect([...files.keys()].filter((p) => p.startsWith("docs/plans/"))).toEqual(["docs/plans/floor-1/page-1.jpg"]);
  expect(d.signedPdf).not.toHaveBeenCalled();
});

it("never waits without end on a weak signal", async () => {
  vi.useFakeTimers();
  try {
    const stuck = deps(files, { signedPdf: vi.fn(() => new Promise<{ url: string }>(() => undefined)) });
    const pending = planSource(scope, stuck);
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(pending).resolves.toMatchObject({ kind: "none" });
  } finally {
    vi.useRealTimers();
  }
  // A download stopped as too slow: the page streams from the link instead.
  const slow = deps(files, {
    download: vi.fn(async () => {
      throw new DownloadStopped("timeout");
    }),
  });
  await expect(planSource(scope, slow)).resolves.toEqual({ kind: "pdf", url: "https://storage/signed.pdf", local: false });
  // Too large by its stated size: the native plan screen.
  const big = deps(files, {
    download: vi.fn(async () => {
      throw new DownloadStopped("too-large");
    }),
  });
  await expect(planSource(scope, big)).resolves.toEqual({ kind: "none", reason: "too-large" });
  expect([...files.keys()]).toEqual([]);
});

describe("a download within its limits", () => {
  const limits = { maxBytes: 1000, stallMs: 100, timeoutMs: 1000 };
  function task() {
    const done = Promise.withResolvers<{ status: number } | undefined>();
    let progress: (p: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void = () => undefined;
    const cancel = vi.fn(async () => done.resolve(undefined));
    const start = (onProgress: typeof progress) => {
      progress = onProgress;
      return { done: done.promise, cancel };
    };
    return { done, cancel, start, progress: (p: Parameters<typeof progress>[0]) => progress(p) };
  }
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("stops at once when the stated size is too large", async () => {
    const t = task();
    const pending = downloadWithin(t.start, limits);
    t.progress({ totalBytesWritten: 10, totalBytesExpectedToWrite: 5000 });
    await expect(pending).rejects.toMatchObject({ why: "too-large" });
    expect(t.cancel).toHaveBeenCalled();
  });

  it("stops when no bytes come for a while, or it runs too long in all", async () => {
    const stalled = task();
    const first = downloadWithin(stalled.start, limits);
    const firstSettled = expect(first).rejects.toMatchObject({ why: "timeout" });
    await vi.advanceTimersByTimeAsync(100);
    await firstSettled;

    const trickle = task();
    const second = downloadWithin(trickle.start, limits);
    const secondSettled = expect(second).rejects.toMatchObject({ why: "timeout" });
    for (let at = 0; at < 1000; at += 50) {
      trickle.progress({ totalBytesWritten: at / 10, totalBytesExpectedToWrite: 900 });
      await vi.advanceTimersByTimeAsync(50);
    }
    await secondSettled;
    expect(trickle.cancel).toHaveBeenCalled();
  });

  it("answers the finished download", async () => {
    const t = task();
    const pending = downloadWithin(t.start, limits);
    t.progress({ totalBytesWritten: 500, totalBytesExpectedToWrite: 900 });
    t.done.resolve({ status: 200 });
    await expect(pending).resolves.toEqual({ status: 200 });
  });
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

it("shows a photo floor's picture from a copy under the page's folder, and refuses odd ids", async () => {
  files.set("docs/plans/floor-1/first.jpg", 300);
  await expect(planSource({ ...scope, photo: true }, deps(files))).resolves.toEqual({
    kind: "image",
    url: "docs/phone-plan-root/plans/floor-1/photo-first.jpg",
  });
  expect(files.get("docs/phone-plan-root/plans/floor-1/photo-first.jpg")).toBe(300);
  await expect(planSource({ ...scope, floorId: "../x" }, deps(files))).resolves.toMatchObject({ kind: "none" });
});
