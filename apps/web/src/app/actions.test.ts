import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock next/cache.revalidatePath — the real one only works inside Next runtime.
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// Mock next/navigation.redirect so any accidental redirect call from upstream
// modules throws a recognizable error rather than crashing on missing context.
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT: ${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

// Mock requireUser — every action calls it first.
vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1", email: "test@example.com" })),
  getCurrentUser: vi.fn(async () => ({
    id: "user-1",
    email: "test@example.com",
  })),
}));

// Mock the Supabase client factory.
// The renameWalkthroughAction calls .from("walkthroughs").update(...).eq(...).eq(...).select(...).single().
// We chain the mock to return a successful row by default; individual tests can override.
const mockSingle = vi.fn(async () => ({
  data: { updated_at: "2026-04-25T00:00:00Z" },
  error: null,
}));
const mockSelect = vi.fn(() => ({ single: mockSingle }));
const mockEq2 = vi.fn(() => ({ select: mockSelect }));
const mockEq1 = vi.fn(() => ({ eq: mockEq2 }));
const mockUpdate = vi.fn(() => ({ eq: mockEq1 }));
const mockFrom = vi.fn(() => ({ update: mockUpdate }));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
  })),
}));

import { renameWalkthroughAction } from "./actions";

describe("renameWalkthroughAction — control-char regex (BLOCKER 1 regression)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-prime the success path after clearAllMocks.
    mockSingle.mockResolvedValue({
      data: { updated_at: "2026-04-25T00:00:00Z" },
      error: null,
    });
  });

  it("accepts names containing hyphens (regression: BLOCKER 1)", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Collier NYC - 120 East 23rd Street",
    });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.updatedAt).toBe("2026-04-25T00:00:00Z");
  });

  it("accepts plain ASCII names", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Plain ASCII Name",
    });
    expect(out.ok).toBe(true);
  });

  it("rejects names containing BEL (0x07)", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Bad\x07Name",
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Name contains invalid characters.");
  });

  it("rejects names containing tab (0x09)", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Tab\tName",
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Name contains invalid characters.");
  });

  it("rejects blank names after trim", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "   ",
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Name cannot be blank.");
  });

  it("rejects names >200 chars", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "a".repeat(201),
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Name is too long (max 200 chars).");
  });
});
