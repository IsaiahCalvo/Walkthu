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
