// Signed addresses for Category icons, shared by every screen that draws a
// Node pin. Each address lasts an hour; this keeps it for 50 minutes, so a
// pin never points at one that just ran out. Offline, a pin shows its glyph.
import { useEffect, useState } from "react";
import { signIconUrls } from "@/lib/templateEdits";

const KEEP_MS = 50 * 60 * 1000;
const known = new Map<string, { url: string; until: number }>();

export function freshIconUrl(path: string | null | undefined, now = Date.now()): string | null {
  if (!path) return null;
  const hit = known.get(path);
  return hit && hit.until > now ? hit.url : null;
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
    const missing = wanted.filter((path) => !freshIconUrl(path));
    const present = () => Object.fromEntries(wanted.flatMap((path) => {
      const url = freshIconUrl(path);
      return url ? [[path, url]] : [];
    }));
    if (missing.length === 0) {
      setUrls(present());
      return;
    }
    void signIconUrls(missing).then((signed) => {
      const until = Date.now() + KEEP_MS;
      for (const [path, url] of Object.entries(signed)) known.set(path, { url, until });
      if (live) setUrls(present());
    });
    return () => {
      live = false;
    };
    // key stands for the list of paths.
  }, [key]);
  return urls;
}
