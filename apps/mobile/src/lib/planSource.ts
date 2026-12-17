// Where the phone plan page on Survey's engine (KAL-953 step 2) reads a
// floor's drawing from. The engine draws the floor's own PDF, not the page
// pictures the native plan screen shows, so the PDF is kept on the phone
// beside them (plans/<floorId>/source-<assetId>.pdf) the first time the floor
// opens with signal, and read from there after, offline too. With no copy
// yet, the page streams it from a signed link while online. A photo floor
// is its picture (planImage.ts already keeps it).
import * as FileSystem from "expo-file-system/legacy";
import { openPdf, type DocumentScope } from "@/features/capture/pdfDocument";
import { planImageUri } from "./planImage";

/** The engine reads a PDF whole; past this the native plan screen is kinder to the phone's memory. */
export const MAX_ENGINE_PDF_BYTES = 100 * 1024 * 1024;

export type PlanSource =
  | { kind: "pdf"; url: string; local: boolean }
  | { kind: "image"; url: string }
  | { kind: "none"; reason: string };

type Deps = {
  documentDirectory: string | null;
  getInfo: (path: string) => Promise<{ exists: boolean; size?: number }>;
  makeDir: (path: string) => Promise<void>;
  readDir: (path: string) => Promise<string[]>;
  download: (url: string, path: string) => Promise<{ status: number }>;
  move: (from: string, to: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
  signedPdf: (scope: DocumentScope) => Promise<{ url: string }>;
  photoUri: (floorId: string) => Promise<string | null>;
};

const defaults: Deps = {
  documentDirectory: FileSystem.documentDirectory,
  getInfo: async (path) => {
    const info = await FileSystem.getInfoAsync(path);
    return { exists: info.exists, size: info.exists && "size" in info ? info.size : undefined };
  },
  makeDir: (path) => FileSystem.makeDirectoryAsync(path, { intermediates: true }),
  readDir: (path) => FileSystem.readDirectoryAsync(path),
  download: (url, path) =>
    FileSystem.downloadAsync(url, path, { sessionType: FileSystem.FileSystemSessionType.FOREGROUND }),
  move: (from, to) => FileSystem.moveAsync({ from, to }),
  remove: (path) => FileSystem.deleteAsync(path, { idempotent: true }),
  signedPdf: (scope) => openPdf(scope),
  photoUri: (floorId) => planImageUri(floorId, 0),
};

export function sourcePdfPath(documentDirectory: string | null, floorId: string, assetId: string): string {
  return `${documentDirectory ?? ""}plans/${floorId}/source-${assetId}.pdf`;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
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
  if (scope.photo) {
    const url = await deps.photoUri(scope.floorId).catch(() => null);
    return url ? { kind: "image", url } : { kind: "none", reason: "This floor's picture isn't on the phone yet." };
  }
  if (!SAFE_ID.test(scope.floorId) || !SAFE_ID.test(scope.assetId)) {
    return { kind: "none", reason: "This floor can't be opened here." };
  }
  const target = sourcePdfPath(deps.documentDirectory, scope.floorId, scope.assetId);
  const saved = await deps.getInfo(target).catch(() => ({ exists: false, size: undefined }));
  if (saved.exists) {
    if ((saved.size ?? 0) > MAX_ENGINE_PDF_BYTES) return { kind: "none", reason: "too-large" };
    return { kind: "pdf", url: target, local: true };
  }
  let signed: string;
  try {
    signed = (await deps.signedPdf(scope)).url;
  } catch (error) {
    return { kind: "none", reason: error instanceof Error ? error.message : "The plan's PDF isn't on the phone yet." };
  }
  const folder = target.slice(0, target.lastIndexOf("/") + 1);
  const temporary = `${target}.download`;
  try {
    await deps.makeDir(folder);
    const result = await deps.download(signed, temporary);
    if (result.status !== 200) throw new Error(`Download ${result.status}`);
    const info = await deps.getInfo(temporary);
    if ((info.size ?? 0) > MAX_ENGINE_PDF_BYTES) {
      await deps.remove(temporary);
      return { kind: "none", reason: "too-large" };
    }
    await deps.move(temporary, target);
    // An older revision's PDF is not drawn again.
    const names = await deps.readDir(folder).catch(() => [] as string[]);
    const keep = target.slice(folder.length);
    for (const name of names) {
      if (name.startsWith("source-") && name.endsWith(".pdf") && name !== keep) await deps.remove(folder + name);
    }
    return { kind: "pdf", url: target, local: true };
  } catch {
    await deps.remove(temporary).catch(() => undefined);
    // Online but the copy failed: the page streams it from the link.
    return { kind: "pdf", url: signed, local: false };
  }
}
