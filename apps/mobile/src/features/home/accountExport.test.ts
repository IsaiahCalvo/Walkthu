import JSZip from "jszip";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const rn = vi.hoisted(() => ({
  Platform: { OS: "ios" as "ios" | "android" },
  Share: { share: vi.fn(), sharedAction: "sharedAction", dismissedAction: "dismissedAction" },
}));
const fs = vi.hoisted(() => ({
  cacheDirectory: "file:///cache/" as string | null,
  EncodingType: { Base64: "base64", UTF8: "utf8" },
  writeAsStringAsync: vi.fn(async () => {}),
  deleteAsync: vi.fn(async () => {}),
  StorageAccessFramework: {
    getUriForDirectoryInRoot: (name: string) => `content://root/${name}`,
    requestDirectoryPermissionsAsync: vi.fn(),
    createFileAsync: vi.fn(),
    writeAsStringAsync: vi.fn(async () => {}),
  },
}));
const db = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("react-native", () => rn);
vi.mock("expo-file-system/legacy", () => fs);
vi.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke: db.invoke } }, mobileSupabaseUrl: "https://db.example.co" }));

import { ACCOUNT_EXPORT_ERROR_TEXT, ACCOUNT_EXPORT_NETWORK_ERROR_TEXT, type ExportManifest } from "@walkthrough/shared";
import { runDownloadMyData } from "./accountExport";

const USER = "11111111-1111-4111-8111-111111111111";
const WALK = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-12-17T09:00:00Z");

function manifest(): ExportManifest {
  return {
    format: 1,
    exported_at: "2026-12-17T09:00:00.000Z",
    account: { id: USER, email: "owner@example.com" },
    tables: { walkthru: { walkthroughs: [{ id: WALK, name: "Lobby walk", owner_id: USER }] } },
    files: [
      { bucket: "walkthrough-assets", path: `${USER}/walkthroughs/${WALK}/photos/p1.jpg`, url: "https://elsewhere.example/storage/v1/object/sign/p1?token=1" },
    ],
  };
}

const fetchFile = vi.fn(async () => new Response("photo bytes"));

beforeEach(() => {
  rn.Platform.OS = "ios";
  fs.cacheDirectory = "file:///cache/";
  rn.Share.share.mockResolvedValue({ action: "sharedAction" });
  db.invoke.mockResolvedValue({ data: manifest(), error: null });
  vi.stubGlobal("fetch", fetchFile);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function entries(base64: string) {
  const zip = await JSZip.loadAsync(base64, { base64: true });
  return Object.keys(zip.files).filter((name) => !name.endsWith("/")).sort();
}

it("on iPhone writes the ZIP to the cache and opens the share sheet to Save to Files", async () => {
  const progress: unknown[] = [];
  const result = await runDownloadMyData((p) => progress.push(p), { now });

  expect(result).toEqual({ parts: 1, fileCount: 1, failures: [] });
  expect(db.invoke).toHaveBeenCalledWith("export-account", { body: {} });
  // The signed link is fetched from the app's own Supabase host.
  expect(fetchFile).toHaveBeenCalledWith("https://db.example.co/storage/v1/object/sign/p1?token=1");
  expect(progress).toEqual([{ done: 0, total: 1 }, { done: 1, total: 1 }]);

  const [url, base64, options] = fs.writeAsStringAsync.mock.calls[0] as unknown as [string, string, unknown];
  expect(url).toMatch(/^file:\/\/\/cache\/\d+-Walkthru data 2026-12-17\.zip$/);
  expect(options).toEqual({ encoding: "base64" });
  expect(await entries(base64)).toEqual(["README.txt", "Walkthru files/Lobby walk/photos/p1.jpg", "data.json"]);
  expect(rn.Share.share).toHaveBeenCalledWith({ url, title: "Walkthru data 2026-12-17.zip" });
  expect(fs.deleteAsync).toHaveBeenCalledWith(url, { idempotent: true });
  expect(fs.StorageAccessFramework.requestDirectoryPermissionsAsync).not.toHaveBeenCalled();
});

it("on iPhone stops quietly when the share sheet is closed without saving", async () => {
  rn.Share.share.mockResolvedValue({ action: "dismissedAction" });
  await expect(runDownloadMyData(vi.fn(), { now })).resolves.toBeNull();
  expect(fs.deleteAsync).toHaveBeenCalledOnce();
});

it("on Android asks for a folder first and writes the ZIP there", async () => {
  rn.Platform.OS = "android";
  fs.StorageAccessFramework.requestDirectoryPermissionsAsync.mockResolvedValue({ granted: true, directoryUri: "content://picked" });
  fs.StorageAccessFramework.createFileAsync.mockResolvedValue("content://picked/zip");

  const result = await runDownloadMyData(vi.fn(), { now });

  expect(result).toEqual({ parts: 1, fileCount: 1, failures: [] });
  // Android refuses the phone's top folder, where the picker starts by itself.
  expect(fs.StorageAccessFramework.requestDirectoryPermissionsAsync).toHaveBeenCalledWith("content://root/Documents");
  expect(fs.StorageAccessFramework.requestDirectoryPermissionsAsync.mock.invocationCallOrder[0])
    .toBeLessThan(db.invoke.mock.invocationCallOrder[0]!);
  expect(fs.StorageAccessFramework.createFileAsync).toHaveBeenCalledWith("content://picked", "Walkthru data 2026-12-17", "application/zip");
  const [uri, base64, options] = fs.StorageAccessFramework.writeAsStringAsync.mock.calls[0] as unknown as [string, string, unknown];
  expect(uri).toBe("content://picked/zip");
  expect(options).toEqual({ encoding: "base64" });
  expect(await entries(base64)).toContain("data.json");
  expect(rn.Share.share).not.toHaveBeenCalled();
  expect(fs.writeAsStringAsync).not.toHaveBeenCalled();
});

it("on Android gathers nothing when the folder picker is closed", async () => {
  rn.Platform.OS = "android";
  fs.StorageAccessFramework.requestDirectoryPermissionsAsync.mockResolvedValue({ granted: false });
  await expect(runDownloadMyData(vi.fn(), { now })).resolves.toBeNull();
  expect(db.invoke).not.toHaveBeenCalled();
});

it("lists a file it could not download in errors.txt and still saves", async () => {
  fetchFile.mockResolvedValueOnce(new Response("gone", { status: 404 }));
  const result = await runDownloadMyData(vi.fn(), { now });
  expect(result?.failures).toHaveLength(1);
  const base64 = (fs.writeAsStringAsync.mock.calls[0] as unknown as [string, string])[1];
  expect(await entries(base64)).toContain("errors.txt");
});

it.each([401, 403, 500])("turns a %s answer into the web's words", async (status) => {
  db.invoke.mockResolvedValue({ data: null, error: { context: { status } } });
  await expect(runDownloadMyData(vi.fn(), { now })).rejects.toThrow(ACCOUNT_EXPORT_ERROR_TEXT[status]);
  expect(rn.Share.share).not.toHaveBeenCalled();
});

it("says the server was out of reach when there is no answer", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  db.invoke.mockResolvedValue({ data: null, error: new Error("Network request failed") });
  await expect(runDownloadMyData(vi.fn(), { now })).rejects.toThrow(ACCOUNT_EXPORT_NETWORK_ERROR_TEXT);
});

it("keeps the phone's ZIP parts to 50 MB, inside its memory, where the web uses 250 MB", async () => {
  const { PHONE_EXPORT_PART_BYTES } = await import("./accountExport");
  const { EXPORT_PART_BYTES } = await import("@walkthrough/shared");
  expect(PHONE_EXPORT_PART_BYTES).toBe(50 * 1024 * 1024);
  expect(EXPORT_PART_BYTES).toBe(250 * 1024 * 1024);
  const { fileURLToPath } = await import("node:url");
  const source = (await import("node:fs")).readFileSync(fileURLToPath(new URL("./accountExport.ts", import.meta.url).href), "utf8");
  expect(source).toContain("partBytes: PHONE_EXPORT_PART_BYTES");
});
