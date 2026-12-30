import { failureWords } from "@/vendor/survey-home/failureWords.js";
import {
  abortedPdfExportError,
  PdfExportError,
  throwIfPdfExportAborted,
} from "./errors";
import {
  getPublicSupabaseEnv,
  type PublicSupabaseEnv,
} from "@/lib/env";
import type { PdfExportSnapshotByteBudget } from "./snapshot-budget";
import { supabaseSchemaHeaders } from "@walkthrough/shared";

type SnapshotResponse = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  body: ReadableStream<Uint8Array> | null;
};

export type PdfSnapshotFetch = (
  url: URL,
  init: {
    method: "GET";
    headers: Record<string, string>;
    signal: AbortSignal;
    cache: "no-store";
  },
) => Promise<SnapshotResponse>;

export type PdfExportSnapshotTransport = {
  supabaseUrl: string;
  publishableKey: string;
  accessToken: string;
  /** Schema holding Walkthru's tables; absent means public. */
  dbSchema?: string;
  fetchImpl?: PdfSnapshotFetch;
};

type SnapshotAuthClient = {
  auth: {
    getSession(): Promise<{
      data: { session: { access_token?: unknown } | null };
      error: unknown;
    }>;
  };
};

export async function createPdfExportSnapshotTransport({
  client,
  signal,
  env = getPublicSupabaseEnv("PDF export snapshot"),
}: {
  client: unknown;
  signal: AbortSignal;
  env?: PublicSupabaseEnv;
}): Promise<PdfExportSnapshotTransport> {
  throwIfPdfExportAborted(signal);
  const { data, error } = await (client as SnapshotAuthClient).auth.getSession();
  throwIfPdfExportAborted(signal);
  const accessToken = data.session?.access_token;
  if (error || typeof accessToken !== "string" || accessToken.length === 0) {
    throw new PdfExportError("Could not authorize this PDF export.");
  }
  return {
    supabaseUrl: env.url,
    publishableKey: env.publishableKey,
    accessToken,
    dbSchema: env.dbSchema,
  };
}

export async function fetchBoundedPdfSnapshotRows({
  url,
  accessToken,
  publishableKey,
  dbSchema = "public",
  signal,
  byteBudget,
  fetchImpl = fetch,
  failureMessage,
}: {
  url: URL;
  accessToken: string;
  publishableKey: string;
  dbSchema?: string;
  signal: AbortSignal;
  byteBudget: PdfExportSnapshotByteBudget;
  fetchImpl?: PdfSnapshotFetch;
  failureMessage: string;
}): Promise<unknown[]> {
  throwIfPdfExportAborted(signal);
  const response = await fetchImpl(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken}`,
      ...supabaseSchemaHeaders(dbSchema),
    },
    signal,
    cache: "no-store",
  });
  if (signal.aborted) {
    await response.body?.cancel(signal.reason).catch(() => {});
    throwIfPdfExportAborted(signal);
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new PdfExportError(response.ok ? failureMessage : failureWords(failureMessage, { status: response.status }));
  }

  const contentLength = Number(response.headers.get("content-length"));
  if (
    Number.isSafeInteger(contentLength) &&
    contentLength >= 0 &&
    contentLength > byteBudget.remainingBytes
  ) {
    await response.body.cancel().catch(() => {});
    byteBudget.consumeBytes(contentLength);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let rejectAbort: ((reason: unknown) => void) | null = null;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });
  const onAbort = () => {
    const reason = signal.reason ?? abortedPdfExportError();
    rejectAbort?.(reason);
    void reader.cancel(reason).catch(() => {});
  };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      throwIfPdfExportAborted(signal);
      const { done, value } = await Promise.race([reader.read(), aborted]);
      throwIfPdfExportAborted(signal);
      if (done) break;
      if (!value) continue;
      byteBudget.consumeBytes(value.byteLength);
      totalBytes += value.byteLength;
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!Array.isArray(parsed)) throw new Error("Snapshot rows must be an array.");
    return parsed;
  } catch {
    throw new PdfExportError(failureMessage);
  }
}

/** Supabase answers with at most this many rows, whatever limit is asked for. */
const SNAPSHOT_PAGE_ROWS = 1_000;

/**
 * Every row of a list, a page at a time, up to one more than `maxRows` so the
 * caller can tell a full list from one that is too long. The URL's order must
 * end in a unique column, or rows made at the same moment could be skipped.
 */
export async function fetchAllBoundedPdfSnapshotRows({
  maxRows,
  ...request
}: Parameters<typeof fetchBoundedPdfSnapshotRows>[0] & {
  maxRows: number;
}): Promise<unknown[]> {
  const rows: unknown[] = [];
  while (rows.length <= maxRows) {
    const url = new URL(request.url);
    const limit = Math.min(SNAPSHOT_PAGE_ROWS, maxRows + 1 - rows.length);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("offset", String(rows.length));
    const page = await fetchBoundedPdfSnapshotRows({ ...request, url });
    for (const row of page) rows.push(row);
    if (page.length < limit) break;
  }
  return rows;
}
