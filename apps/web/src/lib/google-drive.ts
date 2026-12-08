import { driveCall, isDriveError, type DriveAnswer, type FunctionsClient } from "./microsoft-drive";

const provider = "google";
export type GooglePdf = { id: string; name: string };
export type GoogleDriveToken = { accessToken: string; appId: string | null };

export async function googleDriveToken(client: FunctionsClient): Promise<DriveAnswer<GoogleDriveToken>> {
  const token = await driveCall<GoogleDriveToken>(client, "drivePickerToken", { provider });
  if (isDriveError(token)) return token;
  return token.accessToken ? token : { error: "Could not connect to Google Drive." };
}

export async function listGooglePdfs({ accessToken }: GoogleDriveToken, cursor?: string) {
  // The shared sheet-sync token uses drive.file. Drive lists only files already granted to this app.
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.search = new URLSearchParams({
    q: "trashed = false and mimeType = 'application/pdf'",
    fields: "nextPageToken,files(id,name)",
    orderBy: "modifiedTime desc",
    includeItemsFromAllDrives: "true",
    supportsAllDrives: "true",
    pageSize: "40",
    ...(cursor ? { pageToken: cursor } : {}),
  }).toString();
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: "error" });
  if (!response.ok) throw new Error("Could not list Google Drive PDFs. Try again.");
  const page: { files?: GooglePdf[]; nextPageToken?: string } = await response.json();
  return { files: page.files ?? [], cursor: page.nextPageToken };
}

export async function openGooglePdf(client: FunctionsClient, file: GooglePdf) {
  const opened = await driveCall<{ downloadUrl: string; accessToken: string; name?: string }>(client, "driveOpen", {
    provider, driveId: provider, itemId: file.id,
  });
  if (isDriveError(opened)) throw new Error(opened.error);
  const url = opened.downloadUrl ? new URL(opened.downloadUrl) : null;
  if (url?.origin !== "https://www.googleapis.com" || !opened.accessToken) throw new Error("Google Drive did not send a download link.");
  const response = await fetch(url, { headers: { Authorization: `Bearer ${opened.accessToken}` }, redirect: "error" });
  if (!response.ok) throw new Error("Could not download the Google Drive PDF. Try again.");
  const name = opened.name || file.name;
  return new File([await response.blob()], /\.pdf$/i.test(name) ? name : `${name}.pdf`, { type: "application/pdf" });
}

// Save a file to Google Drive (KAL-916). drive.file reaches only what this app
// made or the person picked, so each save goes into a "Walkthru" folder at the
// top of My Drive (made once), as OneDrive saves go to OneDrive › Walkthru.
const FILES = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_TYPE = "application/vnd.google-apps.folder";
export const GOOGLE_SAVE_FOLDER = "Walkthru";

export type GoogleSaved = { id: string | null; name: string; webViewLink: string | null; folder: string };
export class GoogleDriveSaveError extends Error {
  constructor(message: string, readonly code: "not_connected" | "reconnect" | null = null) {
    super(message);
  }
}

const quoted = (text: string) => `'${text.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

async function googleJson<T>(response: Response, what: string): Promise<T> {
  if (response.status === 401) throw new GoogleDriveSaveError("Google needs you to connect again.", "reconnect");
  if (!response.ok) throw new GoogleDriveSaveError(`Google Drive did not ${what} (${response.status}).`);
  return response.json() as Promise<T>;
}

export async function googleAppFolderId(accessToken: string, folderName: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const auth = { Authorization: `Bearer ${accessToken}` };
  const find = new URL(FILES);
  find.search = new URLSearchParams({
    q: `name = ${quoted(folderName)} and mimeType = '${FOLDER_TYPE}' and 'root' in parents and trashed = false`,
    fields: "files(id)",
    spaces: "drive",
    pageSize: "1",
  }).toString();
  const found = await googleJson<{ files?: { id?: string }[] }>(await fetchImpl(find, { headers: auth, redirect: "error" }), "answer");
  const id = found.files?.[0]?.id;
  if (id) return id;
  const made = await googleJson<{ id?: string }>(await fetchImpl(`${FILES}?fields=id`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ name: folderName, mimeType: FOLDER_TYPE, parents: ["root"] }),
    redirect: "error",
  }), "make the folder");
  if (!made.id) throw new GoogleDriveSaveError("Google Drive did not make the folder.");
  return made.id;
}

/** Upload `bytes` as a new file in the app's Google Drive folder, in one resumable upload. */
export async function saveToGoogleDrive(
  client: FunctionsClient,
  { bytes, name, contentType, folderName = GOOGLE_SAVE_FOLDER }: { bytes: Uint8Array; name: string; contentType: string; folderName?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleSaved> {
  const token = await googleDriveToken(client);
  if (isDriveError(token)) {
    const code = token.code === "not_connected" || token.code === "reconnect" ? token.code : null;
    throw new GoogleDriveSaveError(token.error, code);
  }
  const folder = await googleAppFolderId(token.accessToken, folderName, fetchImpl);
  const start = await fetchImpl(`${UPLOAD}?uploadType=resumable&fields=id,name,webViewLink`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": contentType,
      "X-Upload-Content-Length": String(bytes.byteLength),
    },
    body: JSON.stringify({ name, parents: [folder], mimeType: contentType }),
    redirect: "error",
  });
  if (start.status === 401) throw new GoogleDriveSaveError("Google needs you to connect again.", "reconnect");
  const uploadUrl = start.ok ? start.headers.get("Location") : null;
  if (!uploadUrl || !uploadUrl.startsWith("https://www.googleapis.com/")) {
    throw new GoogleDriveSaveError(`Google Drive did not start the upload${start.ok ? "" : ` (${start.status})`}.`);
  }
  const saved = await googleJson<{ id?: string; name?: string; webViewLink?: string }>(
    await fetchImpl(uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: bytes as BodyInit, redirect: "error" }),
    "take the file",
  );
  return { id: saved.id ?? null, name: saved.name || name, webViewLink: saved.webViewLink ?? null, folder: folderName };
}
