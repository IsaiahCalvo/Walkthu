// Where the phone plan page on Survey's engine (KAL-953 step 2) reads a
// floor's drawing from. The engine draws the floor's own PDF, not the page
// pictures the native plan screen shows, so the PDF is kept on the phone
// (phone-plan-root/plans/<floorId>/source-<assetId>.pdf, phonePlanRoot.ts)
// the first time the floor opens with signal, and read from there after,
// offline too. With no copy yet, the page streams it from a signed link
// while online. A photo floor is its picture (planImage.ts keeps it), copied
// under the same root, the only folder the page may read.
//
// Nothing here waits without end: the signed link, the picture and the
// download each have a time limit, and a download stops as soon as the
// file's size says it is too large, so a weak signal falls back instead of
// spinning (the engine screen then has its own limit for the first paint).
import * as FileSystem from "expo-file-system/legacy";
import { openPdf, type DocumentScope } from "@/features/capture/pdfDocument";
import { planImageUri } from "./planImage";
import { legacyFloorFolder, phonePlanFloorFolder } from "./phonePlanRoot";

/** The engine reads a PDF whole; past this the native plan screen is kinder to the phone's memory. */
export const MAX_ENGINE_PDF_BYTES = 100 * 1024 * 1024;
/** The signed link, or the floor's picture, comes in this time or the floor opens natively. */
export const SOURCE_LOOKUP_TIMEOUT_MS = 15_000;
/** A download that gets no bytes for this long has stalled. */
export const DOWNLOAD_STALL_MS = 10_000;
/** A download taking longer than this stops; the page streams from the link instead. */
export const DOWNLOAD_TIMEOUT_MS = 45_000;

export type PlanSource =
  | { kind: "pdf"; url: string; local: boolean }
  | { kind: "image"; url: string }
  | { kind: "none"; reason: string };

export type DownloadLimits = { maxBytes: number; stallMs: number; timeoutMs: number };

/** Why a download stopped before it finished. */
export class DownloadStopped extends Error {
  constructor(readonly why: "too-large" | "timeout") {
    super(why === "too-large" ? "too-large" : "The download took too long.");
    this.name = "DownloadStopped";
  }
}

type Progress = { totalBytesWritten: number; totalBytesExpectedToWrite: number };
type DownloadTask = { done: Promise<{ status: number } | undefined>; cancel: () => Promise<void> };

/**
 * Runs one download within its limits: the size the server states (its
 * Content-Length, in the first progress report) or the bytes written past
 * `maxBytes` stop it at once as too large; no bytes for `stallMs`, or more
 * than `timeoutMs` in all, stop it as too slow.
 */
export function downloadWithin(
  start: (onProgress: (progress: Progress) => void) => DownloadTask,
  limits: DownloadLimits,
  timers: { set: typeof setTimeout; clear: typeof clearTimeout } = { set: setTimeout, clear: clearTimeout },
): Promise<{ status: number }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let task: DownloadTask | null = null;
    let stall: ReturnType<typeof setTimeout> | null = null;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      timers.clear(overall);
      if (stall) timers.clear(stall);
      settle();
    };
    const stop = (why: "too-large" | "timeout") => {
      void task?.cancel().catch(() => undefined);
      finish(() => reject(new DownloadStopped(why)));
    };
    const watchStall = () => {
      if (stall) timers.clear(stall);
      stall = timers.set(() => stop("timeout"), limits.stallMs);
    };
    const overall = timers.set(() => stop("timeout"), limits.timeoutMs);
    watchStall();
    try {
      task = start((progress) => {
        if (settled) return;
        watchStall();
        if (progress.totalBytesExpectedToWrite > limits.maxBytes || progress.totalBytesWritten > limits.maxBytes) {
          stop("too-large");
        }
      });
    } catch (error) {
      finish(() => reject(error));
      return;
    }
    task.done.then(
      (result) => finish(() => (result ? resolve({ status: result.status }) : reject(new DownloadStopped("timeout")))),
      (error: unknown) => finish(() => reject(error)),
    );
  });
}

/** `work`, or a refusal with `message` after `ms`. */
export function withinTime<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

type Deps = {
  documentDirectory: string | null;
  getInfo: (path: string) => Promise<{ exists: boolean; size?: number }>;
  makeDir: (path: string) => Promise<void>;
  readDir: (path: string) => Promise<string[]>;
  download: (url: string, path: string, limits: DownloadLimits) => Promise<{ status: number }>;
  move: (from: string, to: string) => Promise<void>;
  copy: (from: string, to: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
  signedPdf: (scope: DocumentScope) => Promise<{ url: string }>;
  photoUri: (floorId: string) => Promise<string | null>;
  lookupTimeoutMs?: number;
};

const defaults: Deps = {
  documentDirectory: FileSystem.documentDirectory,
  getInfo: async (path) => {
    const info = await FileSystem.getInfoAsync(path);
    return { exists: info.exists, size: info.exists && "size" in info ? info.size : undefined };
  },
  makeDir: (path) => FileSystem.makeDirectoryAsync(path, { intermediates: true }),
  readDir: (path) => FileSystem.readDirectoryAsync(path),
  download: (url, path, limits) =>
    downloadWithin((onProgress) => {
      const task = FileSystem.createDownloadResumable(
        url,
        path,
        { sessionType: FileSystem.FileSystemSessionType.FOREGROUND },
        onProgress,
      );
      return { done: task.downloadAsync(), cancel: () => task.cancelAsync() };
    }, limits),
  move: (from, to) => FileSystem.moveAsync({ from, to }),
  copy: (from, to) => FileSystem.copyAsync({ from, to }),
  remove: (path) => FileSystem.deleteAsync(path, { idempotent: true }),
  signedPdf: (scope) => openPdf(scope),
  photoUri: (floorId) => planImageUri(floorId, 0),
};

export function sourcePdfPath(documentDirectory: string | null, floorId: string, assetId: string): string {
  return `${phonePlanFloorFolder(documentDirectory ?? "", floorId)}source-${assetId}.pdf`;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const NO_SIGNAL = "The plan's PDF isn't on the phone yet, and there's no signal to fetch it.";
const inFlight = new Map<string, Promise<PlanSource>>();

/** The floor's drawing for the engine: a file on the phone where it can be. */
export function planSource(
  scope: DocumentScope & { photo: boolean },
  deps: Deps = defaults,
): Promise<PlanSource> {
  const key = `${scope.userId}:${scope.floorId}:${scope.assetId}:${scope.photo}`;
  const running = inFlight.get(key);
  if (running) return running;
  const job = resolve(scope, deps).finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

async function resolve(scope: DocumentScope & { photo: boolean }, deps: Deps): Promise<PlanSource> {
  if (!SAFE_ID.test(scope.floorId) || !SAFE_ID.test(scope.assetId)) {
    return { kind: "none", reason: "This floor can't be opened here." };
  }
  const lookupMs = deps.lookupTimeoutMs ?? SOURCE_LOOKUP_TIMEOUT_MS;
  if (scope.photo) return photoSource(scope.floorId, deps, lookupMs);
  const target = sourcePdfPath(deps.documentDirectory, scope.floorId, scope.assetId);
  const folder = target.slice(0, target.lastIndexOf("/") + 1);
  const keep = target.slice(folder.length);
  await moveLegacyPdf(scope.floorId, keep, target, folder, deps);
  const saved = await deps.getInfo(target).catch(() => ({ exists: false, size: undefined }));
  if (saved.exists) {
    if ((saved.size ?? 0) > MAX_ENGINE_PDF_BYTES) return { kind: "none", reason: "too-large" };
    return { kind: "pdf", url: target, local: true };
  }
  let signed: string;
  try {
    signed = (await withinTime(deps.signedPdf(scope), lookupMs, NO_SIGNAL)).url;
  } catch (error) {
    return { kind: "none", reason: error instanceof Error ? error.message : NO_SIGNAL };
  }
  const temporary = `${target}.download`;
  try {
    await deps.makeDir(folder);
    const result = await deps.download(signed, temporary, {
      maxBytes: MAX_ENGINE_PDF_BYTES,
      stallMs: DOWNLOAD_STALL_MS,
      timeoutMs: DOWNLOAD_TIMEOUT_MS,
    });
    if (result.status !== 200) throw new Error(`Download ${result.status}`);
    const info = await deps.getInfo(temporary);
    if ((info.size ?? 0) > MAX_ENGINE_PDF_BYTES) throw new DownloadStopped("too-large");
    await deps.move(temporary, target);
    // An older revision's PDF is not drawn again.
    for (const name of await deps.readDir(folder).catch(() => [] as string[])) {
      if (name.startsWith("source-") && name.endsWith(".pdf") && name !== keep) await deps.remove(folder + name);
    }
    return { kind: "pdf", url: target, local: true };
  } catch (error) {
    await deps.remove(temporary).catch(() => undefined);
    if (error instanceof DownloadStopped && error.why === "too-large") return { kind: "none", reason: "too-large" };
    // Online but the copy failed or was too slow: the page streams it from
    // the link (in ranges), and the next open tries to keep it again.
    return { kind: "pdf", url: signed, local: false };
  }
}

/**
 * A PDF kept before the page's files moved under phone-plan-root sat beside
 * native's page pictures: the current one moves over, older revisions go.
 */
async function moveLegacyPdf(floorId: string, keep: string, target: string, folder: string, deps: Deps) {
  if (!deps.documentDirectory) return;
  const legacy = legacyFloorFolder(deps.documentDirectory, floorId);
  const names = await deps.readDir(legacy).catch(() => [] as string[]);
  for (const name of names) {
    if (!name.startsWith("source-") || !name.endsWith(".pdf")) continue;
    try {
      if (name === keep && !(await deps.getInfo(target)).exists) {
        await deps.makeDir(folder);
        await deps.move(legacy + name, target);
      } else {
        await deps.remove(legacy + name);
      }
    } catch {
      // Left where it is: the PDF is fetched again, and this runs again next open.
    }
  }
}

/** A photo floor's picture, copied under the root the page may read. */
async function photoSource(floorId: string, deps: Deps, lookupMs: number): Promise<PlanSource> {
  const missing = { kind: "none" as const, reason: "This floor's picture isn't on the phone yet." };
  const picture = await withinTime(deps.photoUri(floorId), lookupMs, missing.reason).catch(() => null);
  if (!picture || !deps.documentDirectory) return missing;
  const base = picture.slice(picture.lastIndexOf("/") + 1).split(/[?#]/)[0] ?? "";
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(base)) return missing;
  const folder = phonePlanFloorFolder(deps.documentDirectory, floorId);
  const name = `photo-${base}`;
  const target = folder + name;
  try {
    if (!(await deps.getInfo(target)).exists) {
      await deps.makeDir(folder);
      await deps.copy(picture, target);
      for (const old of await deps.readDir(folder).catch(() => [] as string[])) {
        if (old.startsWith("photo-") && old !== name) await deps.remove(folder + old);
      }
    }
  } catch {
    return missing;
  }
  return { kind: "image", url: target };
}
