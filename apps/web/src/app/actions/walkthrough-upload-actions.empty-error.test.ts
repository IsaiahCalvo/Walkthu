import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { createSignedUploadUrlAction } from "./walkthrough-upload-actions";

// Walkthu #929: a quota check that fails on the database must come back as a
// plain message, never "" or raw database text.

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/observability", () => ({
  OBSERVABILITY_EVENTS: { storageCleanupFailed: "storage.cleanup.failed" },
  emitObservabilityEvent: vi.fn(),
}));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn(() => ({})) }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));

const countResult = vi.fn();
const rpc = vi.fn();
const from = vi.fn(() => ({
  select: () => ({ eq: () => ({ is: () => ({ is: countResult }) }) }),
}));

const PLAIN = "Couldn’t save this plan. Try again.";
const upload = () =>
  createSignedUploadUrlAction({ fileName: "floor.png", fileSize: 1024, fileType: "image/png" });

describe("upload quota checks that fail on the database", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(requireUser).mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
    vi.mocked(createClient).mockResolvedValue({ from, rpc } as never);
    countResult.mockResolvedValue({ count: 0, error: null });
    rpc.mockResolvedValue({ data: 0, error: null });
  });

  it("an empty error from the document count shows the plain message", async () => {
    countResult.mockResolvedValue({ count: null, error: { message: "" } });
    await expect(upload()).resolves.toEqual({ ok: false, reason: PLAIN });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("raw database text from the document count is not shown", async () => {
    countResult.mockResolvedValue({
      count: null,
      error: { message: 'column walkthroughs.archived_at does not exist' },
    });
    await expect(upload()).resolves.toEqual({ ok: false, reason: PLAIN });
  });

  it("a failed storage usage check shows the plain message", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "" } });
    await expect(upload()).resolves.toEqual({ ok: false, reason: "Couldn’t check your storage. Try again." });
  });

  it("the storage plan limit still shows its own words", async () => {
    rpc.mockResolvedValue({ data: 2 * 1024 * 1024 * 1024, error: null });
    await expect(upload()).resolves.toEqual({
      ok: false,
      reason: "This upload would exceed the 2 GB storage limit for your plan.",
    });
  });
});
