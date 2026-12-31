import { driveCall, GOOGLE_OFFLINE, isDriveError, tooLargeToOpen, type DriveAnswer, type FunctionsClient } from "./microsoft-drive";
import { endingOf, OFFICE_TYPES } from "./plan-file-words";

const provider = "google";
export type GooglePdf = { id: string; name: string };
export type GoogleDriveToken = { accessToken: string; appId: string | null };

const FILES = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_TYPE = "application/vnd.google-apps.folder";
export const GOOGLE_SAVE_FOLDER = "Walkthru";

export class GoogleDriveSaveError extends Error {
  constructor(message: string, readonly code: "not_connected" | "reconnect" | null = null) {
    super(message);
  }
}

// What Survey's Google picker lists too. Google names a Visio drawing more than one way.
export const GOOGLE_PLAN_TYPES = ["application/pdf", ...Object.values(OFFICE_TYPES), "application/vnd.ms-visio.drawing.main+xml", "application/vnd.visio"];

export const signInCode = (code?: string) => (code === "not_connected" || code === "reconnect" ? code : null);

const quoted = (text: string) => `'${text.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** One Google call. A failure throws in words that say what to do about it. */
async function google(fetchImpl: typeof fetch, url: string | URL, init: RequestInit, failed: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, redirect: "error" });
  } catch {
    throw new GoogleDriveSaveError(GOOGLE_OFFLINE);
  }
  if (response.ok) return response;
  if (response.status === 401) throw new GoogleDriveSaveError("Google needs you to connect again.", "reconnect");
  const body = (await response.json().catch(() => null)) as { error?: { errors?: { reason?: string }[] } } | null;
  const reason = body?.error?.errors?.[0]?.reason ?? "";
  if (reason === "storageQuotaExceeded") throw new GoogleDriveSaveError("Your Google Drive is full. Free some space and try again.");
  if (response.status === 429 || /rateLimitExceeded/i.test(reason)) throw new GoogleDriveSaveError("Google Drive is busy. Try again in a moment.");
  // Google also sends its limits as 403, so those are asked about first.
  if (response.status === 403 && !/LimitExceeded/i.test(reason)) throw new GoogleDriveSaveError("Google Drive doesn't let you do that. Ask the file's owner for access, or connect another Google account.");
  if (response.status === 404) throw new GoogleDriveSaveError("That file was moved or deleted.");
  throw new GoogleDriveSaveError(`${failed} Try again in a moment.`);
}

/**
 * `name`, or "Name 1.pdf", "Name 2.pdf"... when the folder already has it.
 * Google keeps two files with one name side by side; OneDrive numbers the
 * second one, so Walkthru does the same here.
 */
async function freeName(accessToken: string, folder: string, name: string, fetchImpl: typeof fetch): Promise<string> {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ending = dot > 0 ? name.slice(dot) : "";
  const list = new URL(FILES);
  list.search = new URLSearchParams({
    q: `name contains ${quoted(stem)} and ${quoted(folder)} in parents and trashed = false`,
    fields: "files(name)",
    spaces: "drive",
    pageSize: "1000",
  }).toString();
  const response = await google(fetchImpl, list, { headers: { Authorization: `Bearer ${accessToken}` } }, "Google Drive did not answer.");
  const found = (await response.json()) as { files?: { name?: string }[] };
  const taken = new Set((found.files ?? []).map((file) => String(file.name).toLowerCase()));
  let free = name;
  for (let n = 1; taken.has(free.toLowerCase()); n += 1) free = `${stem} ${n}${ending}`;
  return free;
}

export async function googleDriveToken(client: FunctionsClient): Promise<DriveAnswer<GoogleDriveToken>> {
  const token = await driveCall<GoogleDriveToken>(client, "drivePickerToken", { provider });
  if (isDriveError(token)) return token;
  return token.accessToken ? token : { error: "Could not connect to Google Drive." };
}

export async function listGooglePdfs({ accessToken }: GoogleDriveToken, cursor?: string) {
  // The shared sheet-sync token uses drive.file. Drive lists only files already granted to this app.
  const url = new URL(FILES);
  url.search = new URLSearchParams({
    q: `trashed = false and (${GOOGLE_PLAN_TYPES.map((type) => `mimeType = ${quoted(type)}`).join(" or ")})`,
    fields: "nextPageToken,files(id,name)",
    orderBy: "modifiedTime desc",
    includeItemsFromAllDrives: "true",
    supportsAllDrives: "true",
    pageSize: "40",
    ...(cursor ? { pageToken: cursor } : {}),
  }).toString();
  const response = await google(fetch, url, { headers: { Authorization: `Bearer ${accessToken}` } }, "Could not list Google Drive files.");
  const page: { files?: GooglePdf[]; nextPageToken?: string } = await response.json();
  return { files: page.files ?? [], cursor: page.nextPageToken };
}

export async function openGooglePdf(client: FunctionsClient, file: GooglePdf) {
  const office = OFFICE_TYPES[endingOf(file.name)];
  if (office) {
    // The server hands out PDFs only; a Visio or Excel file comes straight from Google, as in Survey.
    const token = await googleDriveToken(client);
    if (isDriveError(token)) throw new GoogleDriveSaveError(token.error, signInCode(token.code));
    const response = await google(fetch, `${FILES}/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`, {
      headers: { Authorization: `Bearer ${token.accessToken}` },
    }, "Could not download the Google Drive file.");
    const blob = await response.blob();
    const tooLarge = tooLargeToOpen(blob.size);
    if (tooLarge) throw new Error(tooLarge);
    return new File([blob], file.name, { type: office });
  }
  const opened = await driveCall<{ downloadUrl: string; accessToken: string; name?: string; size?: number }>(client, "driveOpen", {
    provider, driveId: provider, itemId: file.id,
  });
  if (isDriveError(opened)) throw new GoogleDriveSaveError(opened.error, signInCode(opened.code));
  const tooLarge = tooLargeToOpen(opened.size);
  if (tooLarge) throw new Error(tooLarge);
  const url = opened.downloadUrl ? new URL(opened.downloadUrl) : null;
  if (url?.origin !== "https://www.googleapis.com" || !opened.accessToken) throw new Error("Google Drive did not send a download link.");
  const response = await google(fetch, url, { headers: { Authorization: `Bearer ${opened.accessToken}` } }, "Could not download the Google Drive PDF.");
  const name = opened.name || file.name;
  return new File([await response.blob()], /\.pdf$/i.test(name) ? name : `${name}.pdf`, { type: "application/pdf" });
}

// Save a file to Google Drive (KAL-916). drive.file reaches only what this app
// made or the person picked, so each save goes into a "Walkthru" folder at the
// top of My Drive (made once), as OneDrive saves go to OneDrive › Walkthru.
export type GoogleSaved = { id: string | null; name: string; webViewLink: string | null; folder: string };
export async function googleAppFolderId(accessToken: string, folderName: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const auth = { Authorization: `Bearer ${accessToken}` };
  const find = new URL(FILES);
  find.search = new URLSearchParams({
    q: `name = ${quoted(folderName)} and mimeType = '${FOLDER_TYPE}' and 'root' in parents and trashed = false`,
    fields: "files(id)",
    spaces: "drive",
    pageSize: "1",
  }).toString();
  const answer = await google(fetchImpl, find, { headers: auth }, "Google Drive did not answer.");
  const found = (await answer.json()) as { files?: { id?: string }[] };
  const id = found.files?.[0]?.id;
  if (id) return id;
  const folder = await google(fetchImpl, `${FILES}?fields=id`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ name: folderName, mimeType: FOLDER_TYPE, parents: ["root"] }),
  }, "Google Drive did not make the folder.");
  const made = (await folder.json()) as { id?: string };
  if (!made.id) throw new GoogleDriveSaveError("Google Drive did not make the folder.");
  return made.id;
}

/** Upload `bytes` as a new file in the app's Google Drive folder, in one resumable upload. */
export async function saveToGoogleDrive(
  client: FunctionsClient,
  { bytes, name, contentType, folderName = GOOGLE_SAVE_FOLDER, signal }: { bytes: Uint8Array; name: string; contentType: string; folderName?: string; signal?: AbortSignal },
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleSaved> {
  const token = await googleDriveToken(client);
  // Cancelled: nothing more is sent. An upload cut short leaves no file.
  signal?.throwIfAborted();
  if (isDriveError(token)) throw new GoogleDriveSaveError(token.error, signInCode(token.code));
  const folder = await googleAppFolderId(token.accessToken, folderName, fetchImpl);
  const free = await freeName(token.accessToken, folder, name, fetchImpl);
  signal?.throwIfAborted();
  const start = await google(fetchImpl, `${UPLOAD}?uploadType=resumable&fields=id,name,webViewLink`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": contentType,
      "X-Upload-Content-Length": String(bytes.byteLength),
    },
    body: JSON.stringify({ name: free, parents: [folder], mimeType: contentType }),
  }, "Google Drive did not start the upload.");
  const uploadUrl = start.headers.get("Location");
  if (!uploadUrl || !uploadUrl.startsWith("https://www.googleapis.com/")) {
    throw new GoogleDriveSaveError("Google Drive did not start the upload. Try again in a moment.");
  }
  signal?.throwIfAborted();
  const sent = await google(fetchImpl, uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: bytes as BodyInit, ...(signal ? { signal } : {}) }, "Google Drive did not take the file.");
  const saved = (await sent.json()) as { id?: string; name?: string; webViewLink?: string };
  return { id: saved.id ?? null, name: saved.name || free, webViewLink: saved.webViewLink ?? null, folder: folderName };
}
