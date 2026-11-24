import "server-only";

import { createSupabaseAdminClient } from "./supabase-admin";

// Paid AI that runs on Isaiah's monthly API credits (owner 2026-11-24) spends
// one budget per provider shared with Survey: public.ai_credit_budgets and
// public.ai_credit_spend in the shared database (Survey repo migration
// 20261124010000_ai_credit_budgets.sql). Survey keeps the same rules in
// supabase/functions/_shared/aiCredit.js; change both together.
//
// Each call holds the most it could cost before it goes out. The hold is
// refused once the month's spend would pass the cap, and afterwards the hold
// is swapped for the real cost. A budget that can't be read refuses the
// call: a paid call never goes out unchecked.

export type AiCreditProvider = "openai" | "anthropic";

/** Swap the hold for the real cost in micro-dollars (0 when the call failed). */
export type AiCreditSettle = (actualMicros: number) => Promise<void>;

export type AiCreditHolder = (input: {
  provider: AiCreditProvider;
  micros: number;
}) => Promise<AiCreditSettle | null>;

type CreditRpc = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;

export const AI_CREDIT_APP = "walkthru";

export function createAiCreditHolder(rpc?: CreditRpc): AiCreditHolder {
  return async ({ provider, micros }) => {
    let call: CreditRpc;
    try {
      call = rpc ?? defaultRpc();
    } catch (error) {
      console.error("[ai-credit] no database for the credit budget", error);
      return null;
    }
    const held = Math.max(1, Math.ceil(Number(micros) || 0));
    const { data, error } = await call("reserve_ai_credit", {
      p_provider: provider,
      p_micros: held,
      p_app: AI_CREDIT_APP,
    });
    if (error) {
      console.error("[ai-credit] hold failed", provider, error.message);
      return null;
    }
    if (data !== true) return null;
    let settled = false;
    return async (actualMicros: number) => {
      if (settled) return;
      settled = true;
      const { error: settleError } = await call("settle_ai_credit", {
        p_provider: provider,
        p_held_micros: held,
        p_actual_micros: Math.max(0, Math.ceil(Number(actualMicros) || 0)),
        p_app: AI_CREDIT_APP,
      });
      if (settleError) {
        console.error("[ai-credit] settle failed", provider, settleError.message);
      }
    };
  };
}

function defaultRpc(): CreditRpc {
  // The budget functions live in public, not in Walkthru's own schema.
  const client = createSupabaseAdminClient().schema("public");
  return (name, args) => client.rpc(name, args);
}

export const holdAiCredit: AiCreditHolder = (input) => createAiCreditHolder()(input);

/** The most a text call could cost: every prompt token plus the full output allowance. */
export function textHoldMicros(input: {
  promptChars: number;
  maxOutputTokens: number;
  pricePerMillionIn: number;
  pricePerMillionOut: number;
}): number {
  const promptTokens = Math.ceil(Math.max(0, input.promptChars) / 3.5);
  return Math.ceil(
    promptTokens * input.pricePerMillionIn +
      Math.max(0, input.maxOutputTokens) * input.pricePerMillionOut,
  );
}

export function priceFromEnv(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 && raw?.trim() ? parsed : fallback;
}
