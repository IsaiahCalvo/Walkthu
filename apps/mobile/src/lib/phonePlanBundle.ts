// The plan page on Survey's engine (KAL-953 step 2), unpacked onto the phone.
//
// scripts/pack-phone-plan.mjs zips the built page (apps/web/phone-plan.html)
// into assets/phone-plan/phone-plan.zip with a manifest (phone-plan.json:
// hash, bridge version). The app carries both as assets; the first time a
// zip is opened it is unpacked into <documents>/phone-plan-root/page/<hash>/
// (phonePlanRoot.ts), which the WebView loads from file://, offline, and may
// read nothing outside phone-plan-root. Neither asset is committed: a
// checkout or build that never packed the page has none, and the plan
// screen stays native (null here).
//
// The page's Content-Security-Policy (apps/web/phone-plan.html) lets it fetch
// only its own files and the one storage server a floor's signed PDF link
// points at. That server is this app's own setting, so the unpack writes it
// into the page in place of STORAGE_ORIGIN_TOKEN, and unpacks again if the
// setting changes.
import * as FileSystem from "expo-file-system/legacy";
import { PHONE_PLAN_BRIDGE_VERSION } from "@walkthrough/shared";
import { supabaseEnv } from "./env";
import { legacyPageRoot, phonePlanPageFolder, phonePlanRoot } from "./phonePlanRoot";

/** In the packed page's CSP, where the storage server's origin goes. */
export const STORAGE_ORIGIN_TOKEN = "__PHONE_PLAN_STORAGE_ORIGIN__";

export type PhonePlanManifest = {
  hash: string;
  bridgeVersion: number;
  entry: string;
  files: number;
  bytes: number;
  build: string;
};

export type PhonePlanBundle = {
  /** The one folder the page may read: its own files and the floors' PDFs and pictures. */
  root: string;
  /** The folder the page is unpacked in (file://...). */
  folder: string;
  /** The page itself (file://.../phone-plan.html). */
  entry: string;
  manifest: PhonePlanManifest;
};

type ZipFile = { name: string; dir: boolean; async: (type: "base64" | "string") => Promise<string> };
type Zip = { files: Record<string, ZipFile> };

export type BundleDeps = {
  documentDirectory: string | null;
  manifest: () => unknown;
  /** The zip asset's own file on the phone (expo-asset downloads it into the cache). */
  zipUri: () => Promise<string | null>;
  readBase64: (uri: string) => Promise<string>;
  writeBase64: (path: string, data: string) => Promise<void>;
  writeText: (path: string, text: string) => Promise<void>;
  readText: (path: string) => Promise<string | null>;
  exists: (path: string) => Promise<boolean>;
  makeDir: (path: string) => Promise<void>;
  readDir: (path: string) => Promise<string[]>;
  remove: (path: string) => Promise<void>;
  loadZip: (base64: string) => Promise<Zip>;
  /** The storage server a signed PDF link points at (the page may fetch from it), or null. */
  storageOrigin: () => string | null;
};

/* eslint-disable @typescript-eslint/no-require-imports */
function bundledManifest(): unknown {
  // Metro keeps a missing file in a try block an optional dependency, so a
  // build without the pack still bundles (the require throws here instead).
  try {
    return require("../../assets/phone-plan/phone-plan.json");
  } catch {
    return null;
  }
}

function bundledZip(): number | null {
  try {
    return require("../../assets/phone-plan/phone-plan.zip") as number;
  } catch {
    return null;
  }
}
/* eslint-enable @typescript-eslint/no-require-imports */

const defaults: BundleDeps = {
  documentDirectory: FileSystem.documentDirectory,
  manifest: bundledManifest,
  zipUri: async () => {
    const module = bundledZip();
    if (module === null) return null;
    const { Asset } = await import("expo-asset");
    const asset = Asset.fromModule(module);
    await asset.downloadAsync();
    return asset.localUri ?? null;
  },
  readBase64: (uri) => FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }),
  writeBase64: (path, data) => FileSystem.writeAsStringAsync(path, data, { encoding: FileSystem.EncodingType.Base64 }),
  writeText: (path, text) => FileSystem.writeAsStringAsync(path, text),
  readText: (path) => FileSystem.readAsStringAsync(path).catch(() => null),
  exists: async (path) => (await FileSystem.getInfoAsync(path)).exists,
  makeDir: (path) => FileSystem.makeDirectoryAsync(path, { intermediates: true }),
  readDir: (path) => FileSystem.readDirectoryAsync(path),
  remove: (path) => FileSystem.deleteAsync(path, { idempotent: true }),
  loadZip: async (base64) => {
    const { default: JSZip } = await import("jszip");
    return (await JSZip.loadAsync(base64, { base64: true })) as unknown as Zip;
  },
  storageOrigin: () => {
    try {
      return new URL(supabaseEnv().url).origin;
    } catch {
      return null;
    }
  },
};

const DONE = ".unpacked";
const HASH = /^[0-9a-f]{16,64}$/;
const ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/;

/** The storage origin as a CSP source, or nothing when it isn't a plain origin. */
export function cspOrigin(origin: string | null): string {
  return origin && ORIGIN.test(origin) ? origin : "";
}

/** The bundled page's manifest when it is one this app can talk to, else null. */
export function readPhonePlanManifest(raw: unknown, bridgeVersion = PHONE_PLAN_BRIDGE_VERSION): PhonePlanManifest | null {
  const manifest = raw as Partial<PhonePlanManifest> | null;
  if (!manifest || typeof manifest !== "object") return null;
  if (typeof manifest.hash !== "string" || !HASH.test(manifest.hash)) return null;
  if (manifest.bridgeVersion !== bridgeVersion) return null;
  if (typeof manifest.entry !== "string" || !/^[A-Za-z0-9._-]+\.html$/.test(manifest.entry)) return null;
  return {
    hash: manifest.hash,
    bridgeVersion: manifest.bridgeVersion,
    entry: manifest.entry,
    files: Number(manifest.files) || 0,
    bytes: Number(manifest.bytes) || 0,
    build: typeof manifest.build === "string" ? manifest.build : "unknown",
  };
}

/** A path inside the zip that stays inside the folder it unpacks to. */
export function safeZipPath(name: string): string | null {
  if (!name || name.startsWith("/") || name.includes("\\") || name.includes("\0")) return null;
  const parts = name.split("/");
  if (parts.some((part) => part === ".." || part === ".")) return null;
  return name;
}

let running: Promise<PhonePlanBundle | null> | null = null;

/** The page on the phone, unpacked once per pack; null when the app has none. */
export function phonePlanBundle(deps: BundleDeps = defaults): Promise<PhonePlanBundle | null> {
  if (deps !== defaults) return unpack(deps);
  running ??= unpack(deps).then((bundle) => {
    // A failed unpack is tried again on the next open.
    if (!bundle) running = null;
    return bundle;
  });
  return running;
}

async function unpack(deps: BundleDeps): Promise<PhonePlanBundle | null> {
  try {
    const manifest = readPhonePlanManifest(deps.manifest());
    if (!manifest || !deps.documentDirectory) return null;
    const root = phonePlanRoot(deps.documentDirectory);
    const pages = `${root}page/`;
    const folder = phonePlanPageFolder(deps.documentDirectory, manifest.hash);
    const bundle = { root, folder, entry: folder + manifest.entry, manifest };
    const origin = cspOrigin(deps.storageOrigin());
    // Unpacked once per pack and storage server.
    const done = `${manifest.hash} ${origin}`;
    if ((await deps.readText(folder + DONE)) === done) return bundle;
    const uri = await deps.zipUri();
    if (!uri) return null;
    await deps.remove(folder);
    await deps.makeDir(folder);
    const zip = await deps.loadZip(await deps.readBase64(uri));
    const made = new Set<string>([folder]);
    for (const file of Object.values(zip.files)) {
      if (file.dir) continue;
      const name = safeZipPath(file.name);
      if (!name) throw new Error(`Unsafe path in the plan page pack: ${file.name}`);
      const target = folder + name;
      const dir = target.slice(0, target.lastIndexOf("/") + 1);
      if (!made.has(dir)) {
        await deps.makeDir(dir);
        made.add(dir);
      }
      if (name === manifest.entry) {
        await deps.writeText(target, (await file.async("string")).split(STORAGE_ORIGIN_TOKEN).join(origin));
      } else {
        await deps.writeBase64(target, await file.async("base64"));
      }
    }
    if (!(await deps.exists(bundle.entry))) throw new Error("The plan page pack has no page.");
    await deps.writeText(folder + DONE, done);
    // Older packs go, and the page's folder from before it moved under the root.
    for (const name of await deps.readDir(pages).catch(() => [] as string[])) {
      if (name !== manifest.hash) await deps.remove(pages + name);
    }
    await deps.remove(legacyPageRoot(deps.documentDirectory)).catch(() => undefined);
    return bundle;
  } catch {
    return null;
  }
}
