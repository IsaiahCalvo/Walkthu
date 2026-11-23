import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  cleanupReservations: vi.fn(),
  adminRpc: vi.fn(),
  createAdmin: vi.fn(),
  purgeRecordings: vi.fn(),
  purgeWalkthroughs: vi.fn(),
  purgeFloorUploads: vi.fn(),
  purgePdfPreviews: vi.fn(),
  purgeDeletedMedia: vi.fn(),
  softDeleteOrphanMedia: vi.fn(),
  endStaleRecordings: vi.fn(),
}));

vi.mock("@/lib/supabase-audio-upload-finalization", () => ({
  cleanupExpiredAudioUploadReservations: mocks.cleanupReservations,
}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: mocks.createAdmin,
}));
vi.mock("@/lib/walkthrough-deletion-cleanup", () => ({
  purgeDeletedAudioRecordings: mocks.purgeRecordings,
  purgeDeletedWalkthroughs: mocks.purgeWalkthroughs,
}));
vi.mock("@/lib/floor-asset-object-cleanup", () => ({
  purgeExistingFloorUploadObjects: mocks.purgeFloorUploads,
  purgePdfPreviewObjects: mocks.purgePdfPreviews,
}));

vi.mock("@/lib/deleted-media-file-cleanup", () => ({
  purgeDeletedMediaFiles: mocks.purgeDeletedMedia,
}));
vi.mock("@/lib/orphan-media-cleanup", () => ({
  softDeleteOrphanMediaRows: mocks.softDeleteOrphanMedia,
}));

vi.mock("@/lib/stale-recordings", () => ({
  endStaleRecordings: mocks.endStaleRecordings,
}));

import { GET } from "./route";

const previousSecret = process.env.CRON_SECRET;
const repoRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../../../..",
);
const admin = { rpc: mocks.adminRpc };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.CRON_SECRET = "cron-secret";
  mocks.createAdmin.mockReturnValue(admin);
  mocks.endStaleRecordings.mockResolvedValue({ found: 1, ended: 1, failed: 0 });
  mocks.adminRpc.mockResolvedValue({
    data: [{ expired_reservations: 0, due_recording_purges: 0 }],
    error: null,
  });
  mocks.cleanupReservations.mockResolvedValue({
    expired: 2,
    cleaned: 2,
    failed: 0,
  });
  mocks.purgeRecordings.mockResolvedValue({
    claimed: 1,
    purged: 1,
    failed: 0,
  });
  mocks.purgeWalkthroughs.mockResolvedValue({
    claimed: 1,
    purged: 1,
    failed: 0,
  });
  mocks.purgeFloorUploads.mockResolvedValue({
    claimed: 1,
    purged: 1,
    failed: 0,
  });
  mocks.purgePdfPreviews.mockResolvedValue({
    claimed: 1,
    purged: 1,
    failed: 0,
  });
  mocks.softDeleteOrphanMedia.mockResolvedValue({ checked: 0, hidden: 0, failed: 0 });
  mocks.purgeDeletedMedia.mockResolvedValue({
    claimed: 0,
    purged: 0,
    failed: 0,
  });
});

afterEach(() => {
  if (previousSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = previousSecret;
});

describe("audio cleanup cron", () => {
  it("is registered as the production daily Vercel cron", () => {
    // The web projects deploy from apps/web (KAL-807), so its vercel.json is the one Vercel reads.
    const config = JSON.parse(
      readFileSync(join(repoRoot, "apps/web/vercel.json"), "utf8"),
    ) as { crons?: Array<{ path?: string; schedule?: string }> };

    expect(config.crons).toContainEqual({
      path: "/api/internal/audio-cleanup",
      schedule: "0 3 * * *",
    });
  });

  it("keeps the repo root's vercel.json in step while a project still deploys from the root", () => {
    const rootFile = join(repoRoot, "vercel.json");
    if (!existsSync(rootFile)) return;
    type Config = { crons?: unknown; git?: unknown; regions?: unknown; framework?: unknown };
    const root = JSON.parse(readFileSync(rootFile, "utf8")) as Config;
    const web = JSON.parse(readFileSync(join(repoRoot, "apps/web/vercel.json"), "utf8")) as Config;
    expect(web.crons).toEqual(root.crons);
    expect(web.git).toEqual(root.git);
    expect(web.regions).toEqual(root.regions);
    expect(web.framework).toEqual(root.framework);
  });

  it("rejects requests before creating admin access", async () => {
    const response = await GET(new Request("https://walkthru.example/cron"));

    expect(response.status).toBe(401);
    expect(mocks.createAdmin).not.toHaveBeenCalled();
  });

  it("expires capabilities, purges both tombstones, and reports backlog", async () => {
    const response = await GET(
      new Request("https://walkthru.example/cron", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      batches: 1,
      reservations: { expired: 2, cleaned: 2 },
      recordings: { claimed: 1, purged: 1 },
      walkthroughs: { claimed: 1, purged: 1 },
      floorUploads: { claimed: 1, purged: 1 },
      pdfPreviews: { claimed: 1, purged: 1 },
      staleRecordings: { found: 1, ended: 1, failed: 0 },
      backlog: { before: expect.anything(), after: expect.anything() },
    });
    expect(mocks.endStaleRecordings).toHaveBeenCalledWith(admin);
    expect(mocks.cleanupReservations).toHaveBeenCalledWith(admin, 100);
    expect(mocks.purgeRecordings).toHaveBeenCalledWith(admin, 25);
    expect(mocks.purgeWalkthroughs).toHaveBeenCalledWith(admin, 10);
    expect(mocks.purgeFloorUploads).toHaveBeenCalledWith(admin, 25);
    expect(mocks.purgePdfPreviews).toHaveBeenCalledWith(admin, 25);
    expect(mocks.cleanupReservations.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.purgeRecordings.mock.invocationCallOrder[0]!,
    );
  });

  it("drains repeated full batches but remains bounded", async () => {
    mocks.cleanupReservations.mockResolvedValue({
      expired: 100,
      cleaned: 100,
      failed: 0,
    });
    mocks.purgeRecordings.mockResolvedValue({
      claimed: 25,
      purged: 25,
      failed: 0,
    });
    mocks.purgeWalkthroughs.mockResolvedValue({
      claimed: 10,
      purged: 10,
      failed: 0,
    });
    mocks.purgeFloorUploads.mockResolvedValue({
      claimed: 25,
      purged: 25,
      failed: 0,
    });
    mocks.purgePdfPreviews.mockResolvedValue({
      claimed: 25,
      purged: 25,
      failed: 0,
    });

    const response = await GET(
      new Request("https://walkthru.example/cron", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      batches: 5,
      reservations: { expired: 500 },
      recordings: { claimed: 125 },
      walkthroughs: { claimed: 50 },
      floorUploads: { claimed: 125 },
      pdfPreviews: { claimed: 125 },
    });
    expect(mocks.cleanupReservations).toHaveBeenCalledTimes(5);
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
    expect(mocks.purgeRecordings).not.toHaveBeenCalled();
  });

  it("returns retryable failure while a floor asset object remains queued", async () => {
    mocks.purgePdfPreviews.mockResolvedValueOnce({
      claimed: 1,
      purged: 0,
      failed: 1,
    });

    const response = await GET(
      new Request("https://walkthru.example/cron", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      pdfPreviews: { claimed: 1, purged: 0, failed: 1 },
    });
  });

  it("continues past a backed-off full batch so later cleanup jobs are not starved", async () => {
    mocks.purgePdfPreviews
      .mockResolvedValueOnce({ claimed: 25, purged: 24, failed: 1 })
      .mockResolvedValueOnce({ claimed: 1, purged: 1, failed: 0 });

    const response = await GET(
      new Request("https://walkthru.example/cron", {
        headers: { authorization: "Bearer cron-secret" },
      }),
    );

    expect(response.status).toBe(503);
    expect(mocks.purgePdfPreviews).toHaveBeenCalledTimes(2);
    await expect(response.json()).resolves.toMatchObject({
      batches: 2,
      pdfPreviews: { claimed: 26, purged: 25, failed: 1 },
    });
  });
});
