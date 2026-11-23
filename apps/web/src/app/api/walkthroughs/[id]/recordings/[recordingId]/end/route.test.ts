import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  createClient: vi.fn(),
  endWalkthroughRecording: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/end-walkthrough-recording", () => ({
  endWalkthroughRecording: mocks.endWalkthroughRecording,
}));

import { POST } from "./route";

const WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const RECORDING = "22222222-2222-4222-8222-222222222222";
const supabase = { tag: "supabase" };

function beacon(headers: Record<string, string>, recordingId = RECORDING) {
  return POST(
    new Request(
      `https://walkthru.example/api/walkthroughs/${WALKTHROUGH}/recordings/${recordingId}/end`,
      { method: "POST", headers },
    ),
    { params: Promise.resolve({ id: WALKTHROUGH, recordingId }) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
  mocks.createClient.mockResolvedValue(supabase);
  mocks.endWalkthroughRecording.mockResolvedValue({ ok: true, durationMs: 1234 });
});

describe("recording stopped note", () => {
  it("ends the signed-in user's recording from this site's own page", async () => {
    const response = await beacon({ "sec-fetch-site": "same-origin" });
    expect(response.status).toBe(200);
    expect(mocks.endWalkthroughRecording).toHaveBeenCalledWith({
      supabase,
      userId: "user-1",
      walkthroughId: WALKTHROUGH,
      input: { recordingId: RECORDING },
    });
  });

  it("accepts a matching Origin when the browser sends no fetch-site", async () => {
    const response = await beacon({
      origin: "https://walkthru.example",
      host: "walkthru.example",
    });
    expect(response.status).toBe(200);
  });

  it("refuses a note from another site", async () => {
    expect((await beacon({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(
      (await beacon({ origin: "https://evil.example", host: "walkthru.example" })).status,
    ).toBe(403);
    expect((await beacon({})).status).toBe(403);
    expect(mocks.endWalkthroughRecording).not.toHaveBeenCalled();
  });

  it("needs a sign-in and well-formed ids", async () => {
    expect((await beacon({ "sec-fetch-site": "same-origin" }, "not-a-uuid")).status).toBe(400);
    mocks.getCurrentUser.mockResolvedValue(null);
    expect((await beacon({ "sec-fetch-site": "same-origin" })).status).toBe(401);
    expect(mocks.endWalkthroughRecording).not.toHaveBeenCalled();
  });

  it("reports a recording it can't end", async () => {
    mocks.endWalkthroughRecording.mockResolvedValue({ ok: false, reason: "Recording not found." });
    expect((await beacon({ "sec-fetch-site": "same-origin" })).status).toBe(404);
  });
});
