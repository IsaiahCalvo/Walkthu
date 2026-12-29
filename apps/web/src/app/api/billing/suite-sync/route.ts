import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  fetchSuiteStatus,
  suiteKeyConfigured,
  suitePlanPatch,
  walkthruSuitePlan,
} from "@/lib/kalvoe-suite";
import { reconcileUserPlan, walkthruStripeStanding } from "@/lib/walkthru-stripe-sync";

export const runtime = "nodejs";

/** Every answer past the key check says the Kal Voe checkout is on, so
 * Settings offers Monthly or Annual and the trial only where it can sell them. */
function answer(body: Record<string, unknown>, init?: ResponseInit) {
  return NextResponse.json({ ...body, configured: true }, init);
}

// Turns a Kal Voe plan (Walkthru Pro or the Suite, KAL-856) on or off for the
// signed-in user. The plan is matched by email, so only a confirmed email
// counts: nobody gets a paid plan by signing up with someone else's address.
// The browser calls this when Settings opens and after a checkout; when it
// answers changed, the browser refreshes its session to pick up the plan.
export async function POST() {
  const user = await requireUser();
  if (user.isGuest || !user.email) {
    return NextResponse.json({ ok: true, changed: false });
  }
  if (!suiteKeyConfigured()) {
    return NextResponse.json({ ok: true, changed: false, configured: false });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(user.id);
  if (error || !data.user) {
    return answer({ ok: false, reason: "Could not read your account." }, { status: 500 });
  }
  if (!data.user.email_confirmed_at || !data.user.email) {
    return answer({ ok: true, changed: false });
  }

  let status;
  try {
    status = await fetchSuiteStatus(data.user.email.toLowerCase());
  } catch (cause) {
    console.error("suite-sync: could not reach Kal Voe billing", cause);
    return answer({ ok: false, reason: "Billing is not reachable right now." }, { status: 503 });
  }

  // Read the account again: the Kal Voe call can take seconds, and a Stripe
  // webhook may have saved a Walkthru plan meanwhile. Deciding from the first
  // read could send that paying account to Free (#545).
  const fresh = await admin.auth.admin.getUserById(user.id);
  if (fresh.error || !fresh.data.user) {
    return answer({ ok: false, reason: "Could not read your account." }, { status: 500 });
  }
  const current = (fresh.data.user.app_metadata ?? {}) as Record<string, unknown>;
  const decision = suitePlanPatch(current, status);
  if (decision.kind === "none") {
    // An account whose plan Walkthru's own Stripe pays for hears nothing here.
    const suitePlan = current.stripe_subscription_id ? null : walkthruSuitePlan(status);
    return answer({
      ok: true,
      changed: false,
      apps: status.apps,
      suitePlan,
      ...(status.hadPlan ? { trialUsed: true } : {}),
    });
  }

  // Supabase can't write "only if unchanged", so Walkthru's own Stripe is
  // the referee. Before taking a plan back, and after any write, a paid
  // Walkthru subscription wins: its plan is set from Stripe. A webhook that
  // saves a plan while this runs is either seen by the check after the
  // write, or writes after it (#545).
  const email = data.user.email.toLowerCase();
  const standing = () =>
    walkthruStripeStanding(user.id, { email, customerIds: [current.stripe_customer_id as string | undefined] });
  if (decision.kind === "revoke") {
    const before = await standing();
    if (before === "unknown") {
      return answer({ ok: true, changed: false, apps: status.apps });
    }
    if (before === "paid") {
      try {
        const result = await reconcileUserPlan(user.id);
        return answer({ ok: true, changed: result.changed, plan: "walkthru", apps: status.apps });
      } catch (cause) {
        console.error("suite-sync: could not set the Walkthru plan from Stripe", cause);
        return answer({ ok: true, changed: false, apps: status.apps });
      }
    }
  }

  // Only the plan keys: Supabase merges app_metadata key by key, so sending
  // the rest from the read above would put back anything a webhook changed
  // since.
  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: decision.patch,
  });
  if (updateError) {
    return answer({ ok: false, reason: "Could not update your plan." }, { status: 500 });
  }

  const after = await standing();
  if (after === "paid") {
    try {
      await reconcileUserPlan(user.id);
      return answer({ ok: true, changed: true, plan: "walkthru", apps: status.apps });
    } catch (cause) {
      console.error("suite-sync: could not set the Walkthru plan from Stripe", cause);
      if (decision.kind === "revoke") {
        // Stripe says Walkthru is paid for, but its plan couldn't be saved.
        // Keep the plan level the account had, no longer marked as a Kal Voe
        // grant, so the suite never takes back what Walkthru's Stripe pays
        // for. The webhook or the next sync saves the exact plan.
        await undoRevoke(admin, user.id, current, { paidOnWalkthru: true });
      }
      return answer(
        { ok: false, changed: false, reason: "Could not save your plan. Try again shortly." },
        { status: 503 },
      );
    }
  }
  if (decision.kind === "revoke" && after !== "none") {
    // Not sure the account has no Walkthru plan: never leave Free behind on a
    // doubt. Put the Kal Voe plan back, unless something else has written
    // since; the next sync tries again.
    await undoRevoke(admin, user.id, current);
    return answer({ ok: true, changed: false, apps: status.apps });
  }
  return answer({ ok: true, changed: true, plan: decision.kind, apps: status.apps });
}

const PLAN_KEYS = [
  "account_plan",
  "billing_plan_id",
  "plan_source",
  "cloud_transcription_minutes",
  "max_transcription_minutes",
] as const;

async function undoRevoke(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  userId: string,
  before: Record<string, unknown>,
  { paidOnWalkthru = false }: { paidOnWalkthru?: boolean } = {},
) {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) return;
  const now = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  // Still the Free plan this sync wrote. Supabase merges app_metadata key by
  // key, so a subscription id a webhook saved in the gap can sit next to our
  // Free plan: that must not stop the undo, or Free would be left behind.
  const stillOurRevoke =
    (now.account_plan ?? "free") === "free" &&
    (now.billing_plan_id ?? "free") === "free" &&
    (now.plan_source ?? null) === null;
  if (!stillOurRevoke) return;
  const restored: Record<string, unknown> = Object.fromEntries(PLAN_KEYS.map((key) => [key, before[key] ?? null]));
  // A Walkthru subscription (paid, or saved by a webhook meanwhile) means the
  // plan is no longer the suite's to take back: a later webhook sets it from
  // Stripe, and ends it if the subscription ends.
  if (paidOnWalkthru || now.stripe_subscription_id) restored.plan_source = null;
  await admin.auth.admin.updateUserById(userId, { app_metadata: { ...now, ...restored } });
}
