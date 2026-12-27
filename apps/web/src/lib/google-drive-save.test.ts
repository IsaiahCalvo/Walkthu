import { expect, it } from "vitest";
import { GoogleDriveSaveError, saveToGoogleDrive } from "./google-drive";
import type { FunctionsClient } from "./microsoft-drive";

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

const client = (answer: { data?: unknown; refuse?: unknown }): FunctionsClient & { seen: Record<string, unknown>[] } => {
  const seen: Record<string, unknown>[] = [];
  return {
    seen,
    functions: {
      invoke: async (_name, { body }) => {
        seen.push(body);
        if (answer.refuse) return { data: null, error: { context: json(400, answer.refuse) } };
        return { data: answer.data, error: null };
      },
    },
  };
};

function fakeDrive() {
  const drive = { folders: [] as { id: string; name: string }[], files: [] as { name: string; parents: string[]; size: number }[] };
  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? "GET";
    if (url.pathname === "/upload/session/1") {
      const meta = JSON.parse(url.searchParams.get("meta")!);
      drive.files.push({ ...meta, size: (init.body as Uint8Array).byteLength });
      return json(200, { id: "f1", name: meta.name, webViewLink: "https://drive.google.com/file/d/f1/view" });
    }
    if ((init.headers as Record<string, string>)?.Authorization !== "Bearer t1") return json(401, {});
    if (url.pathname === "/drive/v3/files" && method === "GET") {
      const parent = /' and '([^']*)' in parents and trashed = false$/.exec(url.searchParams.get("q")!)?.[1];
      if (parent && parent !== "root") return json(200, { files: drive.files.filter((f) => f.parents.includes(parent)).map(({ name }) => ({ name })) });
      const name = /name = '([^']*)'/.exec(url.searchParams.get("q")!)?.[1];
      return json(200, { files: drive.folders.filter((f) => f.name === name) });
    }
    if (url.pathname === "/drive/v3/files" && method === "POST") {
      const made = { id: `folder-${drive.folders.length + 1}`, name: JSON.parse(String(init.body)).name };
      drive.folders.push(made);
      return json(200, { id: made.id });
    }
    if (url.pathname === "/upload/drive/v3/files" && method === "POST") {
      const meta = JSON.parse(String(init.body));
      return new Response(null, { status: 200, headers: { Location: `https://www.googleapis.com/upload/session/1?meta=${encodeURIComponent(JSON.stringify(meta))}` } });
    }
    return json(404, {});
  }) as typeof fetch;
  return { drive, fetchImpl };
}

it("saves the PDF into My Drive > Walkthru and reuses that folder next time", async () => {
  const { drive, fetchImpl } = fakeDrive();
  const sheetSync = client({ data: { accessToken: "t1", appId: null } });
  const first = await saveToGoogleDrive(sheetSync, { bytes: new Uint8Array([1, 2, 3]), name: "Level 1.pdf", contentType: "application/pdf" }, fetchImpl);
  expect(first).toEqual({ id: "f1", name: "Level 1.pdf", webViewLink: "https://drive.google.com/file/d/f1/view", folder: "Walkthru" });
  await saveToGoogleDrive(sheetSync, { bytes: new Uint8Array([4]), name: "Level 2.pdf", contentType: "application/pdf" }, fetchImpl);
  expect(drive.folders).toEqual([{ id: "folder-1", name: "Walkthru" }]);
  expect(drive.files).toEqual([
    { name: "Level 1.pdf", parents: ["folder-1"], mimeType: "application/pdf", size: 3 },
    { name: "Level 2.pdf", parents: ["folder-1"], mimeType: "application/pdf", size: 1 },
  ]);
  expect(sheetSync.seen[0]).toMatchObject({ action: "drivePickerToken", provider: "google" });
});

it("says Google needs linking when sheet-sync has no Google account", async () => {
  const { fetchImpl } = fakeDrive();
  const sheetSync = client({ refuse: { error: "Connect Google first.", code: "not_connected" } });
  const err = await saveToGoogleDrive(sheetSync, { bytes: new Uint8Array([1]), name: "a.pdf", contentType: "application/pdf" }, fetchImpl).catch((e) => e);
  expect(err).toBeInstanceOf(GoogleDriveSaveError);
  expect(err.code).toBe("not_connected");
});

it("asks to connect again when Google refuses the token", async () => {
  const { fetchImpl } = fakeDrive();
  const sheetSync = client({ data: { accessToken: "stale", appId: null } });
  const err = await saveToGoogleDrive(sheetSync, { bytes: new Uint8Array([1]), name: "a.pdf", contentType: "application/pdf" }, fetchImpl).catch((e) => e);
  expect(err).toBeInstanceOf(GoogleDriveSaveError);
  expect(err.code).toBe("reconnect");
});

it("numbers a second file of the same name, as OneDrive does", async () => {
  const { drive, fetchImpl } = fakeDrive();
  const save = () => saveToGoogleDrive(client({ data: { accessToken: "t1", appId: null } }),
    { bytes: new Uint8Array([1]), name: "Level 1.pdf", contentType: "application/pdf" }, fetchImpl);
  const names = [(await save()).name, (await save()).name, (await save()).name];
  expect(names).toEqual(["Level 1.pdf", "Level 1 1.pdf", "Level 1 2.pdf"]);
  expect(drive.files.map((f) => f.name)).toEqual(names);
});

it("says offline, full and busy in plain words, with no status number", async () => {
  const save = (fetchImpl: typeof fetch) => saveToGoogleDrive(client({ data: { accessToken: "t1", appId: null } }),
    { bytes: new Uint8Array([1]), name: "a.pdf", contentType: "application/pdf" }, fetchImpl).catch((e: Error) => e.message);
  const refuse = (status: number, reason: string) => (async () => new Response(JSON.stringify({ error: { message: "raw", errors: [{ reason }] } }), { status })) as unknown as typeof fetch;
  expect(await save((async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch)).toBe("Could not reach Google Drive. Check your connection.");
  expect(await save(refuse(403, "storageQuotaExceeded"))).toBe("Your Google Drive is full. Free some space and try again.");
  expect(await save(refuse(403, "userRateLimitExceeded"))).toBe("Google Drive is busy. Try again in a moment.");
  expect(await save(refuse(403, "insufficientFilePermissions"))).toBe("Google Drive doesn't let you do that. Ask the file's owner for access, or connect another Google account.");
  expect(await save(refuse(500, ""))).toBe("Google Drive did not answer. Try again in a moment.");
});
