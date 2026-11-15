import { describe, expect, it, vi } from "vitest";
import { PDF_EXPORT_LIMITS } from "./limits";
import { createPdfExportSnapshotByteBudget } from "./snapshot-budget";
import {
  createPdfExportSnapshotTransport,
  fetchBoundedPdfSnapshotRows,
} from "./snapshot-stream";

function responseStream(
  body: string,
  onCancel = () => {},
): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(body);
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      if (onCancel === noCancel) controller.close();
    },
    cancel: onCancel,
  });
}

const noCancel = () => {};

describe("fetchBoundedPdfSnapshotRows", () => {
  it("creates an authenticated RLS transport without exposing provider errors", async () => {
    const transport = await createPdfExportSnapshotTransport({
      client: {
        auth: {
          getSession: vi.fn(async () => ({
            data: { session: { access_token: "access-token" } },
            error: null,
          })),
        },
      },
      signal: new AbortController().signal,
      env: {
        url: "https://example.supabase.co",
        publishableKey: "publishable-key",
        dbSchema: "walkthru",
      },
    });

    expect(transport).toEqual({
      supabaseUrl: "https://example.supabase.co",
      publishableKey: "publishable-key",
      accessToken: "access-token",
      dbSchema: "walkthru",
    });
  });

  it("cancels the second response before retaining bytes beyond the shared cap", async () => {
    const firstBody = JSON.stringify([
      "a".repeat(PDF_EXPORT_LIMITS.maxSnapshotJsonBytes / 2 - 16),
    ]);
    const secondBody = JSON.stringify([
      "b".repeat(PDF_EXPORT_LIMITS.maxSnapshotJsonBytes / 2 + 16),
    ]);
    const cancelSecond = vi.fn();
    const responses = [
      {
        ok: true,
        status: 200,
        headers: new Headers(),
        body: responseStream(firstBody, noCancel),
      },
      {
        ok: true,
        status: 200,
        headers: new Headers(),
        body: responseStream(secondBody, cancelSecond),
      },
    ];
    const fetchImpl = vi.fn(async () => responses.shift()!);
    const byteBudget = createPdfExportSnapshotByteBudget();
    const request = {
      url: new URL("https://example.supabase.co/rest/v1/annotations"),
      accessToken: "access-token",
      publishableKey: "publishable-key",
      signal: new AbortController().signal,
      byteBudget,
      fetchImpl,
      failureMessage: "Could not load confirmed PDF data.",
    };

    await expect(fetchBoundedPdfSnapshotRows(request)).resolves.toHaveLength(1);
    await expect(fetchBoundedPdfSnapshotRows(request)).rejects.toThrow(
      /snapshot data is too large/i,
    );
    expect(cancelSecond).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      request.url,
      expect.objectContaining({
        headers: expect.objectContaining({
          apikey: "publishable-key",
          Authorization: "Bearer access-token",
        }),
        signal: request.signal,
      }),
    );
  });
});
