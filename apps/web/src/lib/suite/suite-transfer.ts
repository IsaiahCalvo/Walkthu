import type { ReleaseChannel } from "@walkthrough/shared";
import { getPublicSupabaseEnv } from "@/lib/env";
import { webReleaseChannel } from "@/lib/release-channel";
import { plotAppUrl, surveyAppUrl } from "@/lib/suite-apps";
import { createClient } from "@/utils/supabase/client";
import { BadJobFile } from "./bad-job-file";

export const SUITE_UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type SuiteApp = "walkthru" | "survey" | "plot";
const MAX_BYTES = 150 * 1024 * 1024;

function validatedStorageUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid storage URL.");
  }

  if (url.username || url.password) throw new Error("Invalid storage URL.");
  const { hostname, protocol } = url;
  const isLocalHttp = protocol === "http:" &&
    (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
    (hostname === "localhost" || hostname === "127.0.0.1");
  if (isLocalHttp) return url.href;

  const supabaseHost = new URL(getPublicSupabaseEnv("Kal Voe transfers").url).hostname;
  if (protocol !== "https:" || !(
    hostname === supabaseHost ||
    hostname.endsWith(".r2.cloudflarestorage.com") ||
    hostname === "kalvoe.com" ||
    hostname.endsWith(".kalvoe.com")
  )) {
    throw new Error("Invalid storage URL.");
  }
  return url.href;
}

// The transfer goes to the same Supabase project that signed this session in,
// with that session's own token, so any project that runs suite-transfer
// takes it: the hosted suite project, and a local or e2e stack (#1012, #1031).
// Only a project without the function can't, and says so below.
async function transferRequest<T>(body: Record<string, unknown>): Promise<T> {
  const { url, publishableKey } = getPublicSupabaseEnv("Kal Voe transfers");
  const { data, error } = await createClient().auth.getSession();
  if (error || !data.session) throw new Error("Sign in to transfer a project file.");
  const response = await fetch(new URL("/functions/v1/suite-transfer", url), {
    method: "POST",
    redirect: "error",
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${data.session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    const reason = failure?.error;
    if (reason === "not_allowed") throw new Error("You don’t have access to this file. Ask the person who sent it to add you to the project.");
    if (reason === "not_signed_in") throw new Error("Sign in to transfer a project file.");
    if (reason === "no_transfer") throw new BadJobFile("This file is no longer here. Ask for it to be sent again.");
    if (response.status === 404) throw new Error("This server can't send files between Kal Voe apps.");
    throw new Error("Something went wrong on our side. Try again in a minute.");
  }
  return response.json() as Promise<T>;
}

export async function uploadSuiteTransfer({
  projectId, targetApp, title, blob, sourceId,
}: {
  /** None: the document goes on its own, to this person (KAL-1001). */
  projectId: string | null;
  targetApp: Exclude<SuiteApp, "walkthru">;
  title: string;
  blob: Blob;
  sourceId: string;
}) {
  if (!blob.size || blob.size > MAX_BYTES) throw new Error("The job file must be 150 MB or less.");
  const { transferId, uploadUrl } = await transferRequest<{ transferId: string; uploadUrl: string }>({
    op: "upload", ...(projectId ? { projectId } : {}), sourceApp: "walkthru", targetApp, kind: "kvjob", title,
    bytes: blob.size, metadata: { sourceId },
  });
  if (!SUITE_UUID.test(transferId)) throw new Error("Invalid transfer response.");
  const response = await fetch(validatedStorageUrl(uploadUrl), {
    method: "PUT",
    redirect: "error",
    headers: { "Content-Type": "application/zip" },
    body: blob,
  });
  if (!response.ok) throw new Error("The job file could not be uploaded.");
  const committed = await transferRequest<{ ok: boolean; transferId: string }>({
    op: "commit", transferId, bytes: blob.size,
  });
  if (!committed.ok || committed.transferId !== transferId) throw new Error("The job file could not be shared.");
  return transferId;
}

type Transfer = {
  transferId: string;
  projectId: string | null;
  sourceApp: SuiteApp;
  targetApp: SuiteApp;
  title: string;
  kind: string;
  bytes: number;
  metadata?: Record<string, unknown>;
};

export async function downloadSuiteTransfer(projectId: string, transferId: string) {
  const item = await transferRequest<Transfer & { downloadUrl: string }>({ op: "download", transferId });
  if (item.targetApp === "survey" || item.targetApp === "plot") {
    throw new BadJobFile(`This file was sent to ${item.targetApp === "survey" ? "Survey" : "Plot"}. Open the link there.`);
  }
  if (item.transferId !== transferId || (item.projectId ?? "") !== projectId || item.targetApp !== "walkthru" ||
      !["plot", "survey"].includes(item.sourceApp) || item.kind !== "kvjob" ||
      !Number.isSafeInteger(item.bytes) || item.bytes <= 0 || item.bytes > MAX_BYTES) {
    throw new BadJobFile("This job file was sent to a different project or app.");
  }
  const blob = await downloadSuiteFile(item.downloadUrl, item.bytes, MAX_BYTES, "job file");
  return { blob: blob.slice(0, blob.size, "application/zip"), title: item.title };
}

export async function downloadSuiteFile(url: string, expectedBytes: number | null, limit: number, label: string) {
  const response = await fetch(validatedStorageUrl(url), { redirect: "error", cache: "no-store" });
  if (!response.ok) throw new Error(`The ${label} could not be downloaded.`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error(`The ${label} download was incomplete.`);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > (expectedBytes ?? limit)) {
        await reader.cancel();
        throw new Error(`The ${label} download exceeds its expected size.`);
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    reader.releaseLock();
  }
  if (!length || (expectedBytes !== null && length !== expectedBytes)) {
    throw new Error(`The ${label} download was incomplete.`);
  }
  return new Blob(chunks);
}

export async function listSuiteTransfers(projectId: string) {
  const { transfers } = await transferRequest<{
    transfers: { id: string; title: string; target_app: SuiteApp; source_app: SuiteApp; metadata?: Record<string, unknown> }[];
  }>({ op: "list", projectId });
  return {
    transfers: (transfers ?? []).filter(({ id, target_app }) => SUITE_UUID.test(id) && target_app === "walkthru")
      .map(({ id, metadata, title, source_app }) => ({ transferId: id, metadata, title, sourceApp: source_app })),
  };
}

export function suiteTransferUrl(
  app: SuiteApp,
  projectId: string | null,
  transferId: string,
  channel: ReleaseChannel = webReleaseChannel(),
) {
  const baseUrl = app === "walkthru"
    ? "https://walkthru.kalvoe.com/import"
    : app === "survey" ? surveyAppUrl(channel) : plotAppUrl(channel);
  const url = new URL(baseUrl);
  if (projectId) url.searchParams.set("project", projectId);
  url.searchParams.set("transfer", transferId);
  return url.toString();
}
