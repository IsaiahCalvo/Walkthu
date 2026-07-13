import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  cleanupReservations: vi.fn(),
  createAdmin: vi.fn(() => ({})),
  purgeWalkthroughs: vi.fn(),
}));

vi.mock("@/lib/supabase-audio-upload-finalization", () => ({
  cleanupExpiredAudioUploadReservations: mocks.cleanupReservations,
}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: mocks.createAdmin,
}));
vi.mock("@/lib/walkthrough-deletion-cleanup", () => ({
  purgeDeletedWalkthroughs: mocks.purgeWalkthroughs,
}));

import { GET } from "./route";

const previousSecret = process.env.CRON_SECRET;
const repoRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../../../..",
);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.CRON_SECRET = "cron-secret";
  mocks.cleanupReservations.mockResolvedValue({
    expired: 2,
    cleaned: 2,
    failed: 0,
  });
  mocks.purgeWalkthroughs.mockResolvedValue({
    claimed: 1,
    purged: 1,
    failed: 0,
  });
});

afterEach(() => {
  if (previousSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = previousSecret;
});

describe("audio cleanup cron", () => {
  it("is registered as the production daily Vercel cron", () => {
    const config = JSON.parse(
      readFileSync(join(repoRoot, "vercel.json"), "utf8"),
    ) as { crons?: Array<{ path?: string; schedule?: string }> };

    expect(config.crons).toContainEqual({
      path: "/api/internal/audio-cleanup",
      schedule: "0 3 * * *",
    });
  });

  it("rejects requests before creating admin access", async () => {
    const response = await GET(new Request("https://walkthru.example/cron"));

    expect(response.status).toBe(401);
    expect(mocks.createAdmin).not.toHaveBeenCalled();
  });

  it("runs bounded reservation and deferred walkthrough cleanup", async () => {
    const response = await GET(
      new Request("https://walkthru.example/cron", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    expect(mocks.cleanupReservations).toHaveBeenCalledWith({}, 100);
    expect(mocks.purgeWalkthroughs).toHaveBeenCalledWith({}, 10);
    expect(mocks.cleanupReservations.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.purgeWalkthroughs.mock.invocationCallOrder[0]!,
    );
  });

  it("returns a redacted retryable failure when cleanup throws", async () => {
    mocks.cleanupReservations.mockRejectedValueOnce(
      new Error("database details should not escape"),
    );

    const response = await GET(
      new Request("https://walkthru.example/cron", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false });
    expect(mocks.purgeWalkthroughs).not.toHaveBeenCalled();
  });
});
