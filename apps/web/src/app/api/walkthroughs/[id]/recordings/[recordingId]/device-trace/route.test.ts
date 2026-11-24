import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  result: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({
      update: (row: unknown) => {
        mocks.update(row);
        const chain = {
          eq: () => chain,
          is: () => chain,
          select: () => Promise.resolve(mocks.result()),
        };
        return chain;
      },
    }),
  }),
}));

import { POST } from "./route";

const WALK = "44444444-4444-4444-8444-444444444444";
const REC = "77777777-7777-4777-8777-777777777777";
const context = { params: Promise.resolve({ id: WALK, recordingId: REC }) };
const post = (body: unknown, auth = "Bearer token") =>
  POST(
    new Request("https://walkthru.test/x", {
      method: "POST",
      headers: { authorization: auth, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    context,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "me" } }, error: null });
  mocks.result.mockReturnValue({ data: [{ id: REC }], error: null });
});

describe("phone recording device trace", () => {
  it("saves the device and its loudness trace", async () => {
    const response = await post({
      deviceId: "phone-1",
      deviceLabel: "Walkthru app on iPhone",
      levelProfile: { stepMs: 1000, levels: [12, 40] },
    });
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({
      device_id: "phone-1",
      device_label: "Walkthru app on iPhone",
      pause_spans: [],
      level_profile: { stepMs: 1000, levels: [12, 40] },
    });
  });

  it("needs a signed-in user", async () => {
    expect((await post({}, "")).status).toBe(401);
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: "bad" } });
    expect((await post({})).status).toBe(401);
  });

  it("refuses a bad trace", async () => {
    expect((await post({ levelProfile: { stepMs: 1000, levels: [500] } })).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("says try later when the database has no device columns yet", async () => {
    mocks.result.mockReturnValue({ data: null, error: { code: "42703" } });
    expect((await post({ deviceLabel: "x" })).status).toBe(503);
  });

  it("finds nothing for someone else's recording", async () => {
    mocks.result.mockReturnValue({ data: [], error: null });
    expect((await post({ deviceLabel: "x" })).status).toBe(404);
  });
});
