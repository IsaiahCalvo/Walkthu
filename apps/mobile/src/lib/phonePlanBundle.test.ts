import JSZip from "jszip";
import { expect, it, vi } from "vitest";

vi.mock("expo-file-system/legacy", () => ({ documentDirectory: "docs/", EncodingType: { Base64: "base64" } }));

vi.mock("./env", () => ({ supabaseEnv: () => ({ url: "https://project.supabase.co" }) }));

const { cspOrigin, phonePlanBundle, readPhonePlanManifest, safeZipPath } = await import("./phonePlanBundle");

const HASH = "6ed9d844f2903d37f6b4adcf38b93f0b";
const manifest = { hash: HASH, bridgeVersion: 1, entry: "phone-plan.html", files: 2, bytes: 1, build: "abc" };

const PAGE =
  '<html><head><meta http-equiv="Content-Security-Policy" content="connect-src \'self\' file: blob: __PHONE_PLAN_STORAGE_ORIGIN__"></head></html>';

async function packed(extra: Record<string, string> = {}) {
  const zip = new JSZip();
  zip.file("phone-plan.html", PAGE);
  zip.file("assets/app.js", "1");
  for (const [name, body] of Object.entries(extra)) zip.file(name, body);
  return zip.generateAsync({ type: "base64" });
}

function phone(base64: string | null, raw: unknown = manifest, origin: string | null = "https://project.supabase.co") {
  const files = new Map<string, string>();
  const deps = {
    storageOrigin: () => origin,
    readText: async (path: string) => files.get(path) ?? null,
    documentDirectory: "docs/",
    manifest: () => raw,
    zipUri: vi.fn(async () => (base64 ? "cache/phone-plan.zip" : null)),
    readBase64: async () => base64!,
    writeBase64: async (path: string, data: string) => {
      files.set(path, Buffer.from(data, "base64").toString("utf8"));
    },
    writeText: async (path: string, text: string) => {
      files.set(path, text);
    },
    exists: async (path: string) => files.has(path),
    makeDir: async () => undefined,
    readDir: async (root: string) => [
      ...new Set([...files.keys()].filter((p) => p.startsWith(root)).map((p) => p.slice(root.length).split("/")[0]!)),
    ],
    remove: async (path: string) => {
      for (const key of [...files.keys()]) if (key === path || key.startsWith(path)) files.delete(key);
    },
    loadZip: async (data: string) => (await JSZip.loadAsync(data, { base64: true })) as never,
  };
  return { files, deps };
}

it("unpacks the bundled page once per pack under the page's own root, and loads it from the phone's files", async () => {
  const { files, deps } = phone(await packed());
  files.set("docs/phone-plan-root/page/0000000000000000/phone-plan.html", "old");
  // Where the page was unpacked before it had its own root.
  files.set("docs/phone-plan/1111111111111111/phone-plan.html", "older");
  const bundle = await phonePlanBundle(deps);
  expect(bundle).toEqual({
    root: "docs/phone-plan-root/",
    folder: `docs/phone-plan-root/page/${HASH}/`,
    entry: `docs/phone-plan-root/page/${HASH}/phone-plan.html`,
    manifest,
  });
  expect(files.get(`docs/phone-plan-root/page/${HASH}/assets/app.js`)).toBe("1");
  // The page may fetch from this app's own storage server, and nothing else online.
  expect(files.get(bundle!.entry)).toContain("connect-src 'self' file: blob: https://project.supabase.co\"");
  // The older packs went.
  expect(files.has("docs/phone-plan-root/page/0000000000000000/phone-plan.html")).toBe(false);
  expect(files.has("docs/phone-plan/1111111111111111/phone-plan.html")).toBe(false);
  // The second open reads what is there.
  await expect(phonePlanBundle(deps)).resolves.toEqual(bundle);
  expect(deps.zipUri).toHaveBeenCalledTimes(1);
});

it("unpacks again when the storage server changes, and leaves out one that isn't a plain origin", async () => {
  const zip = await packed();
  const { files, deps } = phone(zip);
  await phonePlanBundle(deps);
  deps.storageOrigin = () => "https://other.example.com";
  const bundle = await phonePlanBundle(deps);
  expect(deps.zipUri).toHaveBeenCalledTimes(2);
  expect(files.get(bundle!.entry)).toContain("blob: https://other.example.com\"");
  expect(cspOrigin("https://a.b; script-src *")).toBe("");
  expect(cspOrigin("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
  expect(cspOrigin(null)).toBe("");
});

it("has no page without a pack, or with a pack for another bridge", async () => {
  await expect(phonePlanBundle(phone(null).deps)).resolves.toBeNull();
  await expect(phonePlanBundle(phone(await packed(), null).deps)).resolves.toBeNull();
  await expect(phonePlanBundle(phone(await packed(), { ...manifest, bridgeVersion: 99 }).deps)).resolves.toBeNull();
});

it("refuses a pack with a path that leaves its folder", async () => {
  // JSZip already drops "../" when it reads a zip; the unpack checks again.
  const { files, deps } = phone(await packed());
  deps.loadZip = async () =>
    ({ files: { bad: { name: "../escape.js", dir: false, async: async () => "eA==" } } }) as never;
  await expect(phonePlanBundle(deps)).resolves.toBeNull();
  expect(files.has("docs/phone-plan-root/page/escape.js")).toBe(false);
  expect(files.has(`docs/phone-plan-root/page/${HASH}/.unpacked`)).toBe(false);
  expect(safeZipPath("a/../b")).toBeNull();
  expect(safeZipPath("/abs")).toBeNull();
  expect(safeZipPath("assets/pdfjs-6.4.299/wasm/x.wasm")).toBe("assets/pdfjs-6.4.299/wasm/x.wasm");
});

it("reads only a well-formed manifest", () => {
  expect(readPhonePlanManifest(manifest)).toEqual(manifest);
  expect(readPhonePlanManifest({ ...manifest, hash: "zz" })).toBeNull();
  expect(readPhonePlanManifest({ ...manifest, entry: "../x.html" })).toBeNull();
});
