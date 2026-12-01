import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  fetchSuiteStatus,
  suiteKeyConfigured,
  suitePlanPatch,
} from "@/lib/kalvoe-suite";

export const runtime = "nodejs";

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
    return NextResponse.json({ ok: false, reason: "Could not read your account." }, { status: 500 });
  }
  if (!data.user.email_confirmed_at || !data.user.email) {
    return NextResponse.json({ ok: true, changed: false });
  }

  let status;
  try {
    status = await fetchSuiteStatus(data.user.email.toLowerCase());
  } catch (cause) {
    console.error("suite-sync: could not reach Kal Voe billing", cause);
    return NextResponse.json({ ok: false, reason: "Billing is not reachable right now." }, { status: 503 });
  }

  // Read the account again: the Kal Voe call can take seconds, and a Stripe
  // webhook may have saved a Walkthru plan meanwhile. Deciding from the first
  // read could send that paying account to Free (#545).
  const fresh = await admin.auth.admin.getUserById(user.id);
  if (fresh.error || !fresh.data.user) {
    return NextResponse.json({ ok: false, reason: "Could not read your account." }, { status: 500 });
  }
  const current = (fresh.data.user.app_metadata ?? {}) as Record<string, unknown>;
  const decision = suitePlanPatch(current, status);
  if (decision.kind === "none") {
    return NextResponse.json({ ok: true, changed: false, apps: status.apps });
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: { ...current, ...decision.patch },
  });
  if (updateError) {
    return NextResponse.json({ ok: false, reason: "Could not update your plan." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, changed: true, plan: decision.kind, apps: status.apps });
}
