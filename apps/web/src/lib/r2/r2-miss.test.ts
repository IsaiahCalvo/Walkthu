import { describe, expect, it, vi } from "vitest";
import { type R2MissClient, reportR2CopyMissing } from "./r2-miss";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));

const config = {
  endpoint: "https://acct.r2.cloudflarestorage.com",
  bucket: "b",
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "secret",
  region: "auto",
};
const PATH = "org/walk/source/asset/v1/Plan.pdf";

function makeAdmin({ reserve = true, updateError = null as unknown } = {}) {
  const updates: { values: unknown; path: string }[] = [];
  const rpc = vi.fn(async () => ({ data: reserve, error: null }));
  const admin: R2MissClient = {
    rpc,
    from: () => ({
      update: (values) => ({
        eq: async (_column, path) => {
          updates.push({ values, path });
          return { data: null, error: updateError };
        },
      }),
    }),
  };
  return { admin, rpc, updates };
}

const answer = (status: number) =>
  vi.fn(async () => new Response(null, { status })) as unknown as typeof fetch;

describe("reportR2CopyMissing", () => {
  it("does nothing when R2 is off", async () => {
    const { admin, rpc } = makeAdmin();
    const outcome = await reportR2CopyMissing(PATH, {
      config: null,
      admin: () => admin,
      fetchImpl: answer(404),
    });
    expect(outcome).toBe("off");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("clears the copy record when R2 has no such object", async () => {
    const { admin, rpc, updates } = makeAdmin();
    const fetchImpl = answer(404);
    const outcome = await reportR2CopyMissing(PATH, {
      config,
      admin: () => admin,
      fetchImpl,
    });
    expect(outcome).toBe("cleared");
    expect(rpc).toHaveBeenCalledWith("r2_reserve", { p_class_a: 0, p_class_b: 1 });
    const [url, init] = vi.mocked(fetchImpl).mock.calls[0]!;
    expect(String(url)).toBe(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/org/walk/source/asset/v1/Plan.pdf",
    );
    expect((init as RequestInit).method).toBe("HEAD");
    expect(updates).toEqual([
      { values: { src_etag: null, copied_at: null }, path: PATH },
    ]);
  });

  it("keeps the record when the copy is there or R2 gives another answer", async () => {
    for (const [status, expected] of [
      [200, "present"],
      [403, "unknown"],
    ] as const) {
      const { admin, updates } = makeAdmin();
      const outcome = await reportR2CopyMissing(PATH, {
        config,
        admin: () => admin,
        fetchImpl: answer(status),
      });
      expect(outcome).toBe(expected);
      expect(updates).toEqual([]);
    }
  });

  it("asks R2 nothing over the free-tier cap or for an unsafe path", async () => {
    const over = makeAdmin({ reserve: false });
    const fetchImpl = answer(404);
    expect(
      await reportR2CopyMissing(PATH, { config, admin: () => over.admin, fetchImpl }),
    ).toBe("over_budget");
    expect(
      await reportR2CopyMissing("../x.pdf", { config, admin: () => over.admin, fetchImpl }),
    ).toBe("off");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
