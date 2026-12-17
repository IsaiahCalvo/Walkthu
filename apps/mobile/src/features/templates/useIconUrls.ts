// Category icons, shared by every screen that draws a Node pin (the Templates
// tab, the plan, the Category chips). An icon's storage path never changes
// (a new upload gets a new path), so each one is kept as a file on the device
// the first time it is fetched, and drawn from that file from then on: no
// re-signing and no reload flicker after an edit, and icons still show
// offline. Until its file is kept, a pin draws from a signed address, kept
// here for 50 of its 60 minutes. With neither, a pin shows its glyph (and an
// icon-only Category its default ring, lib/templateAppearance.ts pinPaint).
import { useEffect, useState } from "react";
import { signIconUrls } from "@/lib/templateEdits";

const KEEP_MS = 50 * 60 * 1000;
const known = new Map<string, { url: string; until: number }>();
/** Paths whose file is on the device: path to file:// address. */
const kept = new Map<string, string>();
/** Paths already looked for on the device this session (found or not). */
const looked = new Set<string>();
const downloading = new Set<string>();

type Files = {
  documentDirectory?: string | null;
  cacheDirectory?: string | null;
  getInfoAsync(uri: string): Promise<{ exists: boolean }>;
  makeDirectoryAsync(uri: string, options?: { intermediates?: boolean }): Promise<void>;
  downloadAsync(from: string, to: string): Promise<{ status: number; uri: string }>;
  moveAsync(options: { from: string; to: string }): Promise<void>;
  deleteAsync(uri: string, options?: { idempotent?: boolean }): Promise<void>;
};

let filesModule: Promise<Files | null> | null = null;
function loadFiles(): Promise<Files | null> {
  filesModule ??= import("expo-file-system/legacy")
    .then((mod) => mod as unknown as Files)
    .catch(() => null);
  return filesModule;
}

/** Tests swap the file system for a fake. */
export function setIconFilesForTests(files: Files | null) {
  filesModule = Promise.resolve(files);
  known.clear();
  kept.clear();
  looked.clear();
  downloading.clear();
}

/** The file an icon is kept in: its storage path, made safe as one name. */
export function iconFileName(path: string): string {
  return path.replace(/[^A-Za-z0-9._-]/g, "_");
}

function folderOf(files: Files): string | null {
  const root = files.documentDirectory ?? files.cacheDirectory;
  return root ? `${root}category-icons/` : null;
}

export function freshIconUrl(path: string | null | undefined, now = Date.now()): string | null {
  if (!path) return null;
  const file = kept.get(path);
  if (file) return file;
  const hit = known.get(path);
  return hit && hit.until > now ? hit.url : null;
}

async function keepFile(files: Files, path: string, url: string) {
  const folder = folderOf(files);
  if (!folder || downloading.has(path)) return;
  downloading.add(path);
  const target = folder + iconFileName(path);
  const part = `${target}.part`;
  try {
    await files.makeDirectoryAsync(folder, { intermediates: true }).catch(() => undefined);
    const got = await files.downloadAsync(url, part);
    if (got.status < 200 || got.status >= 300) return;
    await files.moveAsync({ from: part, to: target });
    kept.set(path, target);
  } catch {
    // Kept next time; the signed address serves meanwhile.
  } finally {
    downloading.delete(path);
    await files.deleteAsync(part, { idempotent: true }).catch(() => undefined);
  }
}

/**
 * Addresses for these icons: the kept file where there is one, else a fresh
 * signed address (and the file is fetched behind it for next time).
 */
export async function resolveIconUrls(paths: readonly string[]): Promise<Record<string, string>> {
  const files = await loadFiles();
  const folder = files ? folderOf(files) : null;
  if (files && folder) {
    await Promise.all(paths.filter((path) => !looked.has(path)).map(async (path) => {
      looked.add(path);
      const target = folder + iconFileName(path);
      const info = await files.getInfoAsync(target).catch(() => ({ exists: false }));
      if (info.exists) kept.set(path, target);
    }));
  }
  const missing = paths.filter((path) => !freshIconUrl(path));
  if (missing.length > 0) {
    const signed = await signIconUrls(missing);
    const until = Date.now() + KEEP_MS;
    for (const [path, url] of Object.entries(signed)) {
      known.set(path, { url, until });
      if (files && folder) void keepFile(files, path, url);
    }
  }
  return Object.fromEntries(paths.flatMap((path) => {
    const url = freshIconUrl(path);
    return url ? [[path, url]] : [];
  }));
}

export function useIconUrls(paths: ReadonlyArray<string | null | undefined>): Record<string, string> {
  const wanted = [...new Set(paths.filter((path): path is string => Boolean(path)))].sort();
  const key = wanted.join("|");
  const [urls, setUrls] = useState<Record<string, string>>(() =>
    Object.fromEntries(wanted.flatMap((path) => {
      const url = freshIconUrl(path);
      return url ? [[path, url]] : [];
    })));
  useEffect(() => {
    let live = true;
    void resolveIconUrls(wanted).then((next) => {
      if (!live) return;
      // Same addresses: keep the same object, so nothing redraws.
      setUrls((current) => {
        const same = Object.keys(next).length === Object.keys(current).length
          && Object.entries(next).every(([path, url]) => current[path] === url);
        return same ? current : next;
      });
    });
    return () => {
      live = false;
    };
    // key stands for the list of paths.
  }, [key]);
  return urls;
}
