import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  lock: vi.fn(),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.lock }) }) }),
  })),
}));

import { DELETE } from "./route";

const walkthroughId = "11111111-1111-4111-8111-111111111111";
const recordingId = "22222222-2222-4222-8222-222222222222";
const context = {
  params: Promise.resolve({ id: walkthroughId, recordingId }),
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({
    data: { user: { id: "33333333-3333-4333-8333-333333333333" } },
    error: null,
  });
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  mocks.lock.mockResolvedValue({ data: { id: walkthroughId, locked_at: null }, error: null });
});

describe("mobile audio deletion route", () => {
  it("requires a bearer session", async () => {
    const response = await DELETE(
      new Request("https://walkthru.example/api/recording", {
        method: "DELETE",
      }),
      context,
    );

    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("atomically schedules the exact walkthrough recording", async () => {
    const response = await DELETE(request(), context);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "schedule_audio_recording_deletion_for_walkthrough",
      {
        p_actor_id: "33333333-3333-4333-8333-333333333333",
        p_recording_id: recordingId,
        p_walkthrough_id: walkthroughId,
      },
    );
  });

  it("keeps the recordings of a locked document", async () => {
    mocks.lock.mockResolvedValue({ data: { id: walkthroughId, locked_at: "2026-12-24T12:00:00Z" }, error: null });
    const response = await DELETE(request(), context);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ ok: false, code: "locked" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("passes the audio-only choice through", async () => {
    const response = await DELETE(request("?mode=audio_only"), context);

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "schedule_audio_recording_deletion_for_walkthrough",
      {
        p_actor_id: "33333333-3333-4333-8333-333333333333",
        p_recording_id: recordingId,
        p_walkthrough_id: walkthroughId,
        p_mode: "audio_only",
      },
    );
  });

  it("rejects an unknown delete choice", async () => {
    const response = await DELETE(request("?mode=everything"), context);

    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns a redacted conflict instead of database details", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "postgres table secret" },
    });

    const response = await DELETE(request(), context);

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toEqual({
      ok: false,
      code: "delete_unavailable",
      reason: "Audio recording could not be deleted.",
    });
    expect(JSON.stringify(body)).not.toContain("postgres");
  });

  it("does not mutate a recording outside the requested walkthrough", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null });

    const response = await DELETE(request(), context);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "forbidden",
      reason: "Audio recording deletion is not allowed.",
    });
  });
});

function request(query = "") {
  return new Request(`https://walkthru.example/api/recording${query}`, {
    method: "DELETE",
    headers: { authorization: "Bearer access-token" },
  });
}
