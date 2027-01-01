import "server-only";

// Kal Voe suite plans (KAL-856). One Stripe account, Survey's, sells Walkthru
// Pro and the Kal Voe Suite. A plan belongs to the email it was paid with, so
// Walkthru asks Survey's backend which plans a confirmed email holds:
//   - suite-checkout (public) starts a checkout for a plan;
//   - suite-entitlement (keyed with KALVOE_SUITE_KEY, which must match
//     SUITE_ENTITLEMENT_KEY on Survey's Supabase project) answers the apps an
//     email holds, or makes a Stripe billing page for it.
// A Walkthru plan turns on Pro here, and a Suite plan turns on Pro with the
// Suite's storage. It is written to the user's
// app_metadata with plan_source "kalvoe_suite", so only a plan that came from
// the suite is ever taken away when the suite plan ends.

export const KALVOE_SUITE_SOURCE = "kalvoe_suite";
const DEFAULT_SUITE_API = "https://cvamwtpsuvxvjdnotbeg.supabase.co/functions/v1";

export type SuiteCycle = "monthly" | "yearly";

export type SuiteStatus = {
  apps: string[];
  /** source "apple": bought in an iPhone app, so Apple bills it (KAL-1087). */
  plans: { plan: string; status: string; currentPeriodEnd: string | null; cancelAt: string | null; source?: string }[];
  /** This email holds a plan or held one before, so checkout gives no trial. */
  hadPlan?: boolean;
};

export type SuitePlanPatch =
  | { kind: "grant"; patch: Record<string, unknown> }
  | { kind: "revoke"; patch: Record<string, unknown> }
  | { kind: "none" };

export function suiteApi(env: Record<string, string | undefined> = process.env) {
  return (env.KALVOE_SUITE_API_URL || DEFAULT_SUITE_API).replace(/\/+$/, "");
}

export function suiteKeyConfigured(env: Record<string, string | undefined> = process.env) {
  return Boolean(env.KALVOE_SUITE_KEY);
}

/** The plan that gives this email Walkthru, for Settings to say when it ends or renews. */
export function walkthruSuitePlan(status: SuiteStatus) {
  return status.plans.find((held) => held.plan === "walkthru" || held.plan === "suite") ?? null;
}

/** What to change in a user's app_metadata given the suite's answer. */
export function suitePlanPatch(
  appMeta: Record<string, unknown>,
  status: SuiteStatus,
): SuitePlanPatch {
  const holdsWalkthru = status.apps.includes("walkthru");
  const granted = status.plans.some((held) => held.plan === "suite") ? "pro_suite" : "pro_50";
  const held = appMeta.billing_plan_id ?? appMeta.billingPlanId;
  // Only the exact plans the suite grants (with no Walkthru Stripe
  // subscription) is taken back. A stale plan_source on a plan bought later
  // on Walkthru's own Stripe page never sends a paying account to Free (#543).
  const fromSuite =
    appMeta.plan_source === KALVOE_SUITE_SOURCE &&
    (held === "pro_50" || held === "pro_suite") &&
    !appMeta.stripe_subscription_id;
  const plan = appMeta.account_plan ?? appMeta.accountPlan;
  const isFree = plan === undefined || plan === null || plan === "free";

  // Free, or moved between Walkthru Pro and the Suite.
  if (holdsWalkthru && (isFree || (fromSuite && held !== granted))) {
    return {
      kind: "grant",
      patch: {
        account_plan: "pro",
        billing_plan_id: granted,
        plan_source: KALVOE_SUITE_SOURCE,
        cloud_transcription_minutes: null,
        max_transcription_minutes: null,
      },
    };
  }
  if (!holdsWalkthru && fromSuite) {
    return {
      kind: "revoke",
      patch: {
        account_plan: "free",
        billing_plan_id: "free",
        plan_source: null,
        cloud_transcription_minutes: null,
        max_transcription_minutes: null,
      },
    };
  }
  return { kind: "none" };
}

async function postJson(url: string, body: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, payload };
}

/** The suite plans a confirmed email holds. Throws if the suite is unreachable. */
export async function fetchSuiteStatus(
  email: string,
  env: Record<string, string | undefined> = process.env,
): Promise<SuiteStatus> {
  const key = env.KALVOE_SUITE_KEY;
  if (!key) throw new Error("KALVOE_SUITE_KEY is not set");
  const { ok, status, payload } = await postJson(
    `${suiteApi(env)}/suite-entitlement`,
    { email, action: "status" },
    { "x-kalvoe-suite-key": key },
  );
  if (!ok) throw new Error(`suite-entitlement answered ${status}`);
  return {
    apps: Array.isArray(payload.apps) ? payload.apps.map(String) : [],
    plans: Array.isArray(payload.plans) ? (payload.plans as SuiteStatus["plans"]) : [],
    ...(payload.hadPlan === true ? { hadPlan: true } : {}),
  };
}

/** A Stripe billing page for the suite plans an email holds. */
export async function suitePortalUrl(
  email: string,
  returnUrl: string,
  env: Record<string, string | undefined> = process.env,
): Promise<string | null> {
  const key = env.KALVOE_SUITE_KEY;
  if (!key) return null;
  const { ok, payload } = await postJson(
    `${suiteApi(env)}/suite-entitlement`,
    { email, action: "portal", returnUrl },
    { "x-kalvoe-suite-key": key },
  );
  return ok && typeof payload.url === "string" ? payload.url : null;
}

/** Start a Kal Voe checkout for Walkthru Pro, fixed to this email. */
export async function startSuiteCheckout(
  {
    email,
    cycle = "monthly",
    returnUrl,
  }: { email: string; cycle?: SuiteCycle; returnUrl: string },
  env: Record<string, string | undefined> = process.env,
): Promise<string> {
  const { ok, status, payload } = await postJson(`${suiteApi(env)}/suite-checkout`, {
    plan: "walkthru",
    cycle,
    email,
    returnUrl,
  });
  if (!ok || typeof payload.url !== "string") {
    throw new Error(
      typeof payload.error === "string" ? payload.error : `suite-checkout answered ${status}`,
    );
  }
  return payload.url;
}
