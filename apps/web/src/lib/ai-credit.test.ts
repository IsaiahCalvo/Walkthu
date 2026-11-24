import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./supabase-admin", () => ({
  createSupabaseAdminClient: () => {
    throw new Error("Supabase admin credentials are not configured.");
  },
}));

import { createAiCreditHolder, textHoldMicros } from "./ai-credit";

describe("AI credit holder", () => {
  it("holds, then swaps the hold for the real cost once", async () => {
    const calls: Array<[string, Record<string, unknown>]> = [];
    const hold = createAiCreditHolder(async (name, args) => {
      calls.push([name, args]);
      return { data: true, error: null };
    });
    const settle = await hold({ provider: "openai", micros: 99.2 });
    expect(settle).not.toBeNull();
    await settle!(40);
    await settle!(40);
    expect(calls).toEqual([
      ["reserve_ai_credit", { p_provider: "openai", p_micros: 100, p_app: "walkthru" }],
      ["settle_ai_credit", { p_provider: "openai", p_held_micros: 100, p_actual_micros: 40, p_app: "walkthru" }],
    ]);
  });

  it("refuses when the budget says no, can't be read, or there is no database", async () => {
    expect(await createAiCreditHolder(async () => ({ data: false, error: null }))({ provider: "openai", micros: 5 })).toBeNull();
    expect(await createAiCreditHolder(async () => ({ data: null, error: { message: "down" } }))({ provider: "openai", micros: 5 })).toBeNull();
    expect(await createAiCreditHolder()({ provider: "openai", micros: 5 })).toBeNull();
  });

  it("text hold covers every prompt token and the full output allowance", () => {
    expect(textHoldMicros({ promptChars: 3500, maxOutputTokens: 2048, pricePerMillionIn: 0.4, pricePerMillionOut: 1.6 })).toBe(Math.ceil(400 + 2048 * 1.6));
  });
});
