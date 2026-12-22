import { describe, expect, it, vi } from "vitest";
import {
  assertWalkthroughStorageAvailable,
  parseUsageBytes,
  type StorageQuotaClient,
} from "./storage-quota";

describe("storage quota", () => {
  it("skips usage lookup for unlimited storage plans", async () => {
    const rpc = vi.fn();

    await expect(
      assertWalkthroughStorageAvailable({
        supabase: { rpc } as unknown as StorageQuotaClient,
        plan: "developer",
        additionalBytes: 1024,
      }),
    ).resolves.toEqual({ ok: true, usedBytes: 0, limitBytes: null });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("allows uploads that fit under the plan storage limit", async () => {
    const rpc = vi.fn(async () => ({
      data: String(2 * 1024 * 1024 * 1024 - 2048),
      error: null,
    }));

    await expect(
      assertWalkthroughStorageAvailable({
        supabase: { rpc } as unknown as StorageQuotaClient,
        plan: "free",
        additionalBytes: 1024,
      }),
    ).resolves.toEqual({
      ok: true,
      usedBytes: 2 * 1024 * 1024 * 1024 - 2048,
      limitBytes: 2 * 1024 * 1024 * 1024,
    });
    expect(rpc).toHaveBeenCalledWith("get_walkthrough_storage_usage_bytes");
  });

  it("blocks uploads that would exceed the plan storage limit", async () => {
    const rpc = vi.fn(async () => ({
      data: 2 * 1024 * 1024 * 1024 - 512,
      error: null,
    }));

    await expect(
      assertWalkthroughStorageAvailable({
        supabase: { rpc } as unknown as StorageQuotaClient,
        plan: "free",
        additionalBytes: 1024,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "This upload would exceed the 2 GB storage limit for your plan.",
    });
  });

  it("says a failed check in plain words, with the database's own beside it", async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { message: "usage unavailable" },
    }));

    await expect(
      assertWalkthroughStorageAvailable({
        supabase: { rpc } as unknown as StorageQuotaClient,
        plan: "free",
        additionalBytes: 1024,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Couldn’t check your storage. Try again.",
      error: { message: "usage unavailable" },
    });
  });

  it("parses supported usage result shapes defensively", () => {
    expect(parseUsageBytes(12.9)).toBe(12);
    expect(parseUsageBytes("13")).toBe(13);
    expect(parseUsageBytes([{ total_bytes: "14" }])).toBe(14);
    expect(parseUsageBytes({ total_bytes: 15 })).toBe(15);
    expect(parseUsageBytes("bad")).toBe(0);
  });
});
