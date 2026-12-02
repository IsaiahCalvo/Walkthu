import { describe, expect, it, vi } from "vitest";
import type { FunctionsClient } from "@supabase/functions-js";
import { UPLOAD_PIECE_BYTES, saveToOneDrive, stopSaveWith } from "./microsoft-drive";

// Walkthru #564: Cancel closed the OneDrive save dialog, but the PDF still
// uploaded. A cancelled save sends nothing more.

function client(onCreate: () => void = () => {}) {
  return {
    functions: {
      invoke: vi.fn(async () => {
        onCreate();
        return { data: { uploadUrl: "https://up.example/1" }, error: null };
      }),
    },
  } as unknown as { functions: FunctionsClient };
}

const ok = () => new Response(JSON.stringify({ name: "Plan.pdf" }), { status: 201 });

describe("cancelling a OneDrive save", () => {
  it("cancelled while Microsoft opens the upload: no bytes go up, and the upload is closed", async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => ok());
    const saved = await saveToOneDrive(
      client(() => controller.abort()) as never,
      { name: "Plan.pdf", bytes: new Uint8Array(10), signal: controller.signal },
      fetchImpl as unknown as typeof fetch,
    );
    expect(saved).toEqual({ error: "Save cancelled.", code: "cancelled" });
    expect(fetchImpl.mock.calls.map(([, init]) => init.method)).toEqual(["DELETE"]);
  });

  it("cancelled between pieces: the rest is not sent", async () => {
    const controller = new AbortController();
    const methods: string[] = [];
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      methods.push(init.method ?? "GET");
      if (init.method === "PUT") controller.abort();
      return new Response("{}", { status: 202 });
    });
    const bytes = new Uint8Array(UPLOAD_PIECE_BYTES * 2 + 1);
    stopSaveWith(bytes, controller.signal);
    const saved = await saveToOneDrive(client() as never, { name: "Plan.pdf", bytes }, fetchImpl as unknown as typeof fetch);
    expect(saved).toEqual({ error: "Save cancelled.", code: "cancelled" });
    expect(methods).toEqual(["PUT", "DELETE"]);
  });

  it("a save nobody cancels sends every piece", async () => {
    const fetchImpl = vi.fn(async () => ok());
    const saved = await saveToOneDrive(client() as never, { name: "Plan.pdf", bytes: new Uint8Array(10) }, fetchImpl as unknown as typeof fetch);
    expect(saved).toEqual({ name: "Plan.pdf", webUrl: null });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
