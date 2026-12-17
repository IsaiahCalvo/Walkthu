// Category icons for the phone plan page on Survey's engine (KAL-953 step 2).
// The page may read only its own root (phonePlanRoot.ts), and the app keeps
// icons elsewhere (useIconUrls: <documents>/category-icons/), so a kept icon
// is copied under the root once and the page draws that copy. A signed link
// (an icon not kept yet) stays as it is: the page's CSP allows the storage
// server. Anything else is left out, and the pin shows its glyph.
import * as FileSystem from "expo-file-system/legacy";

export type IconDeps = {
  exists: (path: string) => Promise<boolean>;
  makeDir: (path: string) => Promise<void>;
  copy: (from: string, to: string) => Promise<void>;
};

const defaults: IconDeps = {
  exists: async (path) => (await FileSystem.getInfoAsync(path)).exists,
  makeDir: (path) => FileSystem.makeDirectoryAsync(path, { intermediates: true }),
  copy: (from, to) => FileSystem.copyAsync({ from, to }),
};

const SAFE_NAME = /^[A-Za-z0-9._-]{1,200}$/;

/** Each icon as an address the page may load, by storage path. */
export async function iconsForPage(
  urls: Readonly<Record<string, string>>,
  root: string,
  deps: IconDeps = defaults,
): Promise<Record<string, string>> {
  const folder = `${root}icons/`;
  const out: Record<string, string> = {};
  let made = false;
  for (const [path, url] of Object.entries(urls)) {
    if (url.startsWith(root) || url.startsWith("https://")) {
      out[path] = url;
      continue;
    }
    // Only a plain file of the app's (no step up out of its folder).
    if (!url.startsWith("file:") || url.split("/").some((part) => part === "..")) continue;
    const name = url.slice(url.lastIndexOf("/") + 1);
    if (!SAFE_NAME.test(name)) continue;
    const target = folder + name;
    try {
      if (!(await deps.exists(target))) {
        if (!made) {
          await deps.makeDir(folder);
          made = true;
        }
        await deps.copy(url, target);
      }
      out[path] = target;
    } catch {
      // The pin shows its glyph.
    }
  }
  return out;
}
