// Open a plan from OneDrive, SharePoint or Teams. Walkthru shares Survey's
// database and users, so it calls Survey's `sheet-sync` function, which holds
// the person's Microsoft sign-in (one sign-in for both apps). The server only
// hands back a short-lived download link; the PDF bytes come straight from
// Microsoft to the browser.

import { endingOf, OFFICE_TYPES, TOO_LARGE_FILE } from "@/lib/plan-file-words";
import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import { rememberDriveSource } from "./drive-source";
import { desktopDrive } from "./desktop/desktop-app";
import { nativeShellSignIn } from "./native-shell-window";
import { openSignInTab } from "./sign-in-tab";

export const DRIVE_FUNCTION = "sheet-sync";
// The finish page (public/google-connected.html) leaves the sign-in code here,
// under the same key Survey uses, for the tab that pressed Connect.
export const CLAIM_KEY = "survey-sheet-sync-claim";
const CLAIM_FRESH_MS = 10 * 60 * 1000;

export type DriveFile = {
  name: string;
  driveId: string;
  itemId: string;
  size: number;
  modifiedAt?: string | null;
  where?: string | null;
};
export type DrivePlace = { name: string; folder: string; kind?: "mine" | "shared" | "sites" };
export type DriveListing = {
  folder?: string;
  name?: string;
  folders: string[];
  places: DrivePlace[];
  files: DriveFile[];
  file?: DriveFile;
  /** The folder holds more than the server lists. */
  more?: boolean;
};
export type DriveAnswer<T> = T | { error: string; code?: string };

export type DriveProvider = "msgraph" | "google";
export type FunctionsClient = {
  functions: {
    invoke: (
      name: string,
      options: { body: Record<string, unknown> },
    ) => Promise<{ data: unknown; error: unknown }>;
  };
};

export const OFFLINE = "Could not reach Microsoft. Check your connection.";
export const GOOGLE_OFFLINE = "Could not reach Google Drive. Check your connection.";
/** A save the user cancelled. Nothing more is sent. */
const CANCELLED = { error: "Save cancelled.", code: "cancelled" } as const;
const SERVER_TROUBLE = "OneDrive hit a problem on our side. Try again in a moment.";

export function isDriveError(value: unknown): value is { error: string; code?: string } {
  return Boolean(value && typeof value === "object" && typeof (value as { error?: unknown }).error === "string");
}

export function driveHttpError(status?: number): { error: string; code?: string } | undefined {
  switch (status) {
    case 401: return { error: "Connect Microsoft again to continue.", code: "reconnect" };
    case 403: return { error: "Your Microsoft account does not have access to this location.", code: "read_only" };
    case 404: return { error: "This file or folder may have moved or been deleted.", code: "gone" };
    case 409:
    case 412: return { error: "The file changed in Microsoft 365. You can save a copy.", code: "conflict" };
    case 423: return { error: "The file is locked in Microsoft 365. You can save a copy.", code: "locked" };
    case 429:
    case 503: return { error: "Microsoft 365 is busy. Try again shortly.", code: "busy" };
    case 507: return { error: "There is no room left in OneDrive for this file.", code: "full" };
  }
}

async function waitToRetry(response: Pick<Response, "status" | "headers"> | undefined, attempt: number, signal?: AbortSignal) {
  if (attempt >= 2 || (response?.status !== 429 && response?.status !== 503)) return false;
  const header = response.headers?.get("Retry-After");
  const seconds = header ? Number(header) : NaN;
  const delay = Number.isFinite(seconds) ? seconds * 1000 : header ? Date.parse(header) - Date.now() : NaN;
  const wait = Number.isFinite(delay) ? Math.max(0, delay) : 500 * 2 ** attempt;
  if (wait > 10_000 || signal?.aborted) return false;
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, wait);
    signal?.addEventListener("abort", done, { once: true });
  });
  return !signal?.aborted;
}

async function fetchDrive(
  fetchImpl: typeof fetch,
  url: string,
  init?: RequestInit,
): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetchImpl(url, init);
    if (!(await waitToRetry(response, attempt, init?.signal ?? undefined))) return response;
  }
}

async function errorOf(error: unknown, provider: DriveProvider): Promise<{ error: string; code?: string }> {
  const err = error as { name?: string; context?: Response };
  const google = provider === "google";
  const offline = google ? GOOGLE_OFFLINE : OFFLINE;
  const friendly = google ? undefined : driveHttpError(err?.context?.status);
  try {
    const body = (await err?.context?.json?.()) as { error?: unknown; code?: unknown } | undefined;
    // Walkthru's own sign-in has ended, not the Microsoft or Google one.
    if (body?.error === "unauthorized") return { error: "Your Walkthru sign-in has ended. Sign in again.", code: "signed_out" };
    if (body && typeof body.error === "string") {
      if (body.code === "busy" && friendly) return friendly;
      const message = body.error.replace(/\bSurvey\b/g, "Walkthru");
      return typeof body.code === "string" ? { error: message, code: body.code } : friendly ?? { error: message };
    }
  } catch {
    // Not JSON.
  }
  if (err?.name === "FunctionsFetchError" || !err?.context) return { error: offline };
  return friendly ?? { error: google ? "Google Drive hit a problem. Try again in a moment." : SERVER_TROUBLE };
}

export async function driveCall<T>(
  client: FunctionsClient,
  action: string,
  body: Record<string, unknown> = {},
): Promise<DriveAnswer<T>> {
  const provider = body.provider === "google" ? "google" : "msgraph";
  try {
    const readOnly = ["status", "driveBrowse", "driveOpen", "drivePickerToken", "driveSites", "driveSiteLibraries"].includes(action);
    for (let attempt = 0; ; attempt += 1) {
      const { data, error } = await client.functions.invoke(DRIVE_FUNCTION, { body: { action, ...body } });
      if (!error) return (data ?? {}) as T;
      if (!readOnly || !(await waitToRetry((error as { context?: Response }).context, attempt))) return errorOf(error, provider);
    }
  } catch {
    return { error: provider === "google" ? GOOGLE_OFFLINE : OFFLINE };
  }
}

/** One step down from `folder` (the drive's top is ""). */
export function childFolder(folder: string, name: string): string {
  return folder ? `${folder.replace(/\/$/, "")}/${name}` : name;
}

/** One step up, or null at the top. A shared place's own top goes back to "". */
export function parentFolder(folder: string): string | null {
  if (!folder) return null;
  const end = folder.lastIndexOf("/");
  return end === -1 ? "" : folder.slice(0, end);
}

export function readClaim(
  since: number, storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage, provider: DriveProvider = "msgraph",
): string | null {
  try {
    const raw = storage?.getItem(CLAIM_KEY);
    const c = raw ? (JSON.parse(raw) as { provider?: unknown; code?: unknown; at?: unknown }) : null;
    if (
      c &&
      c.provider === provider &&
      typeof c.code === "string" &&
      typeof c.at === "number" &&
      c.at >= since - 1000 &&
      Date.now() - c.at < CLAIM_FRESH_MS
    ) {
      return c.code;
    }
  } catch {
    // Storage off.
  }
  return null;
}

export function forgetClaim(storage: Pick<Storage, "removeItem"> | undefined = globalThis.localStorage) {
  try {
    storage?.removeItem(CLAIM_KEY);
  } catch {
    // Nothing to forget.
  }
}

// How the claim ended, for the finish page: it reads this when the code goes,
// so it never says "connected" when the server refused the code. Same key as
// Survey. Write it before forgetClaim.
export const CLAIM_RESULT_KEY = "survey-sheet-sync-claim-result";

export function tellClaimResult(
  ok: boolean, storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage, provider: DriveProvider = "msgraph",
) {
  try {
    storage?.setItem(CLAIM_RESULT_KEY, JSON.stringify({ provider, ok, at: Date.now() }));
  } catch {
    // The page falls back to "go back to Walkthru".
  }
}

/** Finish a sign-in said yes to in another browser or on another device, from the code its last page shows. */
export async function claimMicrosoftCode(
  client: FunctionsClient,
  code: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const claimed = await driveCall(client, "claim", { provider: "msgraph", code: code.trim().toUpperCase() });
  if (isDriveError(claimed)) return { ok: false, error: claimed.error || "That code did not work. Try again." };
  return { ok: true };
}

type Connection = { connected?: boolean; email?: string | null };
type Status = { microsoft?: Connection; google?: Connection };

export async function driveConnectionStatus(client: FunctionsClient, provider: DriveProvider) {
  const res = await driveCall<Status>(client, "status", provider === "google" ? { provider } : {});
  if (isDriveError(res)) return res;
  const connection = provider === "google" ? res.google : res.microsoft;
  return { connected: Boolean(connection?.connected), email: connection?.email ?? null };
}

/** Whether Microsoft and Google are connected, in one answer. Null when there was none. */
export async function driveConnections(client: FunctionsClient): Promise<{ microsoft: boolean; google: boolean } | null> {
  const res = await driveCall<Status>(client, "status");
  return isDriveError(res) ? null : { microsoft: Boolean(res.microsoft?.connected), google: Boolean(res.google?.connected) };
}

export const microsoftStatus = (client: FunctionsClient) => driveConnectionStatus(client, "msgraph");

const CONNECT_POLL_MS = 2000;
// As long as the sign-in code works, so the finish page and this tab end together.
const CONNECT_FOR_MS = CLAIM_FRESH_MS;

const companyName = (provider: DriveProvider) => (provider === "google" ? "Google" : "Microsoft");

/** The finish page, on the one address the server always lets a sign-in return to. */
const FINISH_ORIGIN = "https://walkthru.kalvoe.com";

/**
 * The same sign-in inside Walkthru's phone app. The consent page opens in the
 * phone's sign-in sheet, which shares no storage with this page, so the
 * finish page is told where to go back to first (#start) and then sends its
 * code back in the address that closes the sheet.
 */
async function connectDriveOnPhone(
  client: FunctionsClient,
  provider: DriveProvider,
  signIn: NonNullable<ReturnType<typeof nativeShellSignIn>>,
  wasCancelled: () => boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const company = companyName(provider);
  const closed = { ok: false, error: `${company} sign-in was closed. Try again.` } as const;
  const res = await driveCall<{ url?: string }>(client, "connect", { appOrigin: FINISH_ORIGIN, provider, client: "phone" });
  if (wasCancelled()) return closed;
  if (isDriveError(res)) return { ok: false, error: res.error };
  if (!res.url) return { ok: false, error: `Could not start ${company} sign-in.` };
  const start = new URLSearchParams({ start: res.url, return: signIn.returnTo });
  const back = await signIn.open(`${FINISH_ORIGIN}/google-connected.html?provider=${provider}#${start}`);
  if (!back || wasCancelled()) return closed;
  const answer = new URLSearchParams(back.split("#")[0].split("?").slice(1).join("&"));
  return claimAnswer(client, provider, { result: answer.get("result"), code: answer.get("code") });
}

/** The code, or the reason there is none, that came back from a sign-in outside this page. */
async function claimAnswer(client: FunctionsClient, provider: DriveProvider, { result, code }: { result: string | null; code: string | null }) {
  const company = companyName(provider);
  if (!code) {
    if (result === "cancelled") return { ok: false, error: `${company} sign-in was closed. Try again.` } as const;
    if (result === "personal") {
      return { ok: false, error: "That is a personal account. Use the work or school Microsoft account your company gives you." } as const;
    }
    if (result === "no_access") {
      return { ok: false, error: `${company} was not connected: Walkthru needs permission to open and save your files.` } as const;
    }
    return { ok: false, error: `${company} sign-in did not finish. Try again.` } as const;
  }
  const claimed = await driveCall(client, "claim", { provider, code });
  return isDriveError(claimed) ? { ok: false, error: claimed.error } as const : { ok: true } as const;
}

/**
 * The desktop app opens the consent page in the person's own browser (Google
 * refuses an app's window) and gives back what its finish page left (KAL-1078).
 */
async function connectDriveOnDesktop(
  client: FunctionsClient,
  provider: DriveProvider,
  desktop: NonNullable<ReturnType<typeof desktopDrive>>,
  wasCancelled: () => boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const company = companyName(provider);
  const closed = { ok: false, error: `${company} sign-in was closed. Try again.` } as const;
  const failed = { ok: false, error: `Could not start ${company} sign-in.` } as const;
  // The person closed the window that asked, so the app stops waiting too.
  const watch = setInterval(() => { if (wasCancelled()) desktop.cancel(); }, 300);
  try {
    const back = await desktop.start();
    const res = await driveCall<{ url?: string }>(client, "connect", { appOrigin: window.location.origin, provider, client: "desktop", back });
    if (wasCancelled()) return closed;
    if (isDriveError(res)) return { ok: false, error: res.error };
    if (!res.url) return failed;
    const answer = await desktop.open(res.url);
    return !answer || wasCancelled() ? closed : await claimAnswer(client, provider, answer);
  } catch {
    return failed;
  } finally {
    clearInterval(watch);
    desktop.cancel();
  }
}

/** What the finish page said when the sign-in did not work out, or null. */
function signInRefused(provider: DriveProvider, since: number): string | null {
  try {
    const result = JSON.parse(globalThis.localStorage?.getItem(CLAIM_RESULT_KEY) || "null");
    if (result?.provider !== provider || !(result.at >= since) || result.cancelled !== true) return null;
    const company = companyName(provider);
    if (result.result === "cancelled") return `${company} was not connected: you stopped before saying yes.`;
    if (result.result === "no_access") return `${company} was not connected: Walkthru needs permission to open and save your files.`;
    if (result.result === "personal") return "That is a personal Microsoft account. Use the work or school one your company gives you.";
    return `${company} sign-in did not finish. Try again.`;
  } catch {
    return null; // Storage off.
  }
}

/**
 * The provider's consent page in a new tab. It comes back to this site's finish
 * page, which leaves a code that this tab sends to the server. Call it straight
 * from the click, or pass the `tab` that the click opened.
 */
export async function connectDrive(
  client: FunctionsClient,
  provider: DriveProvider,
  {
    tab: given = undefined as Window | null | undefined,
    open = undefined as ((url: string) => unknown) | undefined,
    origin = window.location.origin,
    sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    now = () => Date.now(),
    cancelled: wasCancelled = (): boolean => false,
    phone = nativeShellSignIn(),
    desktop = desktopDrive(),
  } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (phone) return connectDriveOnPhone(client, provider, phone, wasCancelled);
  if (desktop) return connectDriveOnDesktop(client, provider, desktop, wasCancelled);
  const company = companyName(provider);
  const cancelled = { ok: false, error: `${company} sign-in was closed. Try again.` } as const;
  const tab = open ? null : given === undefined ? openSignInTab(company) : given;
  if (!open && !tab) {
    return { ok: false, error: `Your browser stopped the ${company} sign-in tab. Allow pop-ups for Walkthru, then try again.` };
  }
  const fail = (answer: { ok: false; error: string }) => {
    try {
      tab?.close();
    } catch {
      // Already closed.
    }
    return answer;
  };
  // Microsoft can also be finished on another device with the typed code, so
  // its status counts too. That only proves this sign-in worked when the
  // account was not connected before it: an ended one can still be listed.
  const [res, before] = await Promise.all([
    driveCall<{ url?: string }>(client, "connect", { appOrigin: origin, provider, client: "web" }),
    provider === "msgraph" ? driveConnectionStatus(client, provider) : null,
  ]);
  if (wasCancelled()) return fail(cancelled);
  if (isDriveError(res)) return fail({ ok: false, error: res.error });
  if (!res.url) return fail({ ok: false, error: `Could not start ${company} sign-in.` });
  const wasOff = before !== null && !isDriveError(before) && !before.connected;
  const started = now();
  if (open) open(res.url);
  else if (tab && !tab.closed) tab.location.href = res.url;
  else return cancelled;
  while (now() < started + CONNECT_FOR_MS) {
    await sleep(CONNECT_POLL_MS);
    if (wasCancelled()) return cancelled;
    const code = readClaim(started, undefined, provider);
    if (code) {
      const claimed = await driveCall(client, "claim", { provider, code });
      // The connection dropped: the code stays good, so the next round tries it again.
      if (isDriveError(claimed) && (claimed.error === OFFLINE || claimed.error === GOOGLE_OFFLINE)) continue;
      tellClaimResult(!isDriveError(claimed), undefined, provider);
      forgetClaim();
      return isDriveError(claimed) ? { ok: false, error: claimed.error } : { ok: true };
    }
    const refused = signInRefused(provider, started);
    if (refused) return { ok: false, error: refused };
    if (!wasOff) continue;
    const status = await driveConnectionStatus(client, provider);
    if (!isDriveError(status) && status.connected) return { ok: true };
  }
  return { ok: false, error: `${company} sign-in did not finish. Try again.` };
}

export function connectMicrosoft(client: FunctionsClient, options?: Parameters<typeof connectDrive>[2]) {
  return connectDrive(client, "msgraph", options);
}

export const SHAREPOINT_SITES = "sharepoint:";
export const isSharePointDirectory = (folder: string) => folder.startsWith(SHAREPOINT_SITES);

/** `recent` with an empty search lists the newest plans the sign-in reaches. */
export async function browseDrive(
  client: FunctionsClient,
  request: { folder?: string; search?: string; folderLink?: string; recent?: boolean },
): Promise<DriveAnswer<DriveListing>> {
  if (!request.folderLink && request.folder === SHAREPOINT_SITES) {
    const result = await driveCall<{ sites: { id: string; name: string }[] }>(
      client, "driveSites", { search: request.search?.trim() || "*" },
    );
    if (isDriveError(result)) return result;
    if (!Array.isArray(result.sites)) return { error: "SharePoint site browsing is unavailable. Open a SharePoint link to continue." };
    return {
      folder: SHAREPOINT_SITES, name: "SharePoint Sites", folders: [], files: [],
      places: result.sites.map(({ id, name }): DrivePlace => ({ name, folder: SHAREPOINT_SITES + "/" + encodeURIComponent(id), kind: "sites" })),
    };
  }
  if (!request.folderLink && request.folder && isSharePointDirectory(request.folder)) {
    const siteId = decodeURIComponent(request.folder.slice(SHAREPOINT_SITES.length + 1));
    const result = await driveCall<{ places: DrivePlace[] }>(client, "driveSiteLibraries", { siteId });
    if (isDriveError(result)) return result;
    if (!Array.isArray(result.places)) return { error: "Could not list the site's document libraries." };
    return { folder: request.folder, folders: [], files: [], places: result.places };
  }
  // `office`: Walkthru opens Visio drawings and Excel workbooks too, not only PDFs.
  const result = await driveCall<Partial<DriveListing>>(client, "driveBrowse", { ...request, office: true });
  if (isDriveError(result)) return result;
  return { ...result, folders: result.folders ?? [], places: result.places ?? [], files: result.files ?? [] };
}

/** A picked file, downloaded straight from Microsoft. */
// Walkthru takes plans up to 50 MB (upload-flow.ts). Said before the download, not after it.
export const tooLargeToOpen = (size?: number) => (Number(size) > MAX_UPLOAD_BYTES ? TOO_LARGE_FILE : null);

export async function openDrivePdf(
  client: FunctionsClient,
  file: Pick<DriveFile, "driveId" | "itemId" | "name">,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<File | { error: string; code?: string }> {
  const opened = await driveCall<{ downloadUrl?: string; name?: string; size?: number; eTag?: string | null; cTag?: string | null; webUrl?: string | null }>(client, "driveOpen", {
    driveId: file.driveId,
    itemId: file.itemId,
    ...(OFFICE_TYPES[endingOf(file.name)] ? { kind: endingOf(file.name) } : {}),
  });
  if (isDriveError(opened)) return opened;
  const tooLarge = tooLargeToOpen(opened.size);
  if (tooLarge) return { error: tooLarge };
  if (!opened.downloadUrl) return { error: "Microsoft did not give a download link for that file." };
  try {
    const response = await fetchDrive(fetchImpl, opened.downloadUrl);
    if (!response.ok) return driveHttpError(response.status) ?? { error: "Microsoft 365 could not download the file. Try opening it again." };
    const bytes = await response.arrayBuffer();
    const name = opened.name || file.name || "Plan.pdf";
    // The converted PDF cannot be saved back over the original Visio or Excel file.
    const office = OFFICE_TYPES[endingOf(name)];
    if (office) return new File([bytes], name, { type: office });
    const picked = new File([bytes], name, { type: "application/pdf" });
    rememberDriveSource(picked, {
      driveId: file.driveId,
      itemId: file.itemId,
      name,
      eTag: opened.eTag ?? null,
      cTag: opened.cTag ?? null,
      webUrl: opened.webUrl ?? null,
    });
    return picked;
  } catch {
    return { error: OFFLINE };
  }
}

export function formatDriveSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Where Walkthru saves files in someone's OneDrive. Microsoft makes the folder on first save. */
export const SAVE_FOLDER = "Walkthru";

/**
 * Microsoft takes at most 60 MiB in one upload piece, and every piece but the
 * last must be a whole number of 320 KiB blocks. 10 MiB is 32 blocks.
 */
export const UPLOAD_PIECE_BYTES = 320 * 1024 * 32;

/**
 * Save `bytes` as a new file in OneDrive (`folder` under the drive's top).
 * When the name is in use: "ask" answers with code "taken" and saves nothing,
 * "replace" writes over that file, and "copy" lets Microsoft number the new one.
 */
export async function saveToOneDrive(
  client: FunctionsClient,
  {
    name,
    bytes,
    folder = SAVE_FOLDER,
    taken,
    signal,
  }: { name: string; bytes: Uint8Array; folder?: string; taken?: "ask" | "replace" | "copy"; signal?: AbortSignal },
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ name: string; webUrl: string | null } | { error: string; code?: string }> {
  if (signal?.aborted) return CANCELLED;
  const made = await driveCall<{ uploadUrl?: string }>(client, "driveCreate", { folder, title: name, ...(taken && { taken }) });
  if (isDriveError(made)) return made;
  if (!made.uploadUrl) return { error: "Microsoft did not open an upload." };
  if (signal?.aborted) {
    // Close the upload Microsoft opened; nothing was sent to it.
    void fetchImpl(made.uploadUrl, { method: "DELETE" }).catch(() => {});
    return CANCELLED;
  }
  const item = await uploadInPieces(made.uploadUrl, bytes, fetchImpl, signal);
  // Microsoft can also find the name in use only once the file is in.
  if (isDriveError(item)) return taken === "ask" && item.code === "conflict" ? { error: "That name is taken.", code: "taken" } : item;
  return { name: item.name || name, webUrl: item.webUrl || null };
}

/** What Microsoft answers once the last piece of an upload is in. */
export type UploadedDriveItem = { name?: string; webUrl?: string; eTag?: string; cTag?: string };

/** Send `bytes` to an upload link Microsoft opened, piece by piece. */
export async function uploadInPieces(
  uploadUrl: string,
  bytes: Uint8Array,
  fetchImpl: typeof fetch = globalThis.fetch,
  signal?: AbortSignal,
): Promise<UploadedDriveItem | { error: string; code?: string }> {
  const cancel = () => {
    void fetchImpl(uploadUrl, { method: "DELETE" }).catch(() => {});
    return CANCELLED;
  };
  try {
    const total = bytes.byteLength;
    let start = 0;
    let response: Response;
    do {
      if (signal?.aborted) return cancel();
      const end = Math.min(start + UPLOAD_PIECE_BYTES, total);
      response = await fetchDrive(fetchImpl, uploadUrl, {
        method: "PUT",
        headers: { "Content-Range": `bytes ${start}-${Math.max(end - 1, 0)}/${total}` },
        body: (start === 0 && end === total ? bytes : bytes.subarray(start, end)) as unknown as BodyInit,
        signal,
      });
      if (signal?.aborted) return cancel();
      if (!response.ok) return driveHttpError(response.status) ?? { error: "Microsoft 365 could not save the file. Try again." };
      start = end;
    } while (start < total);
    return ((await response.json().catch(() => null)) ?? {}) as UploadedDriveItem;
  } catch {
    if (signal?.aborted) return cancel();
    return { error: OFFLINE };
  }
}
