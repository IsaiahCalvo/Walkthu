"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient as createBrowserSupabase } from "@/utils/supabase/client";

// A Walkthru Pro or Kal Voe Suite plan bought on kalvoe.com, or through
// Walkthru's own checkout, is turned on by asking the server to check the
// buyer's plan (KAL-856). Home and the Subscription settings both ask, so a
// buyer sees Pro as soon as Walkthru opens, not only after opening
// Settings > Subscription. When the server changes the plan, a fresh session
// carries it, and the page reloads to show it.

const RETRY_DELAY_MS = 3000;
const TRIES_AFTER_CHECKOUT = 6;

// Home and Settings can mount together; they share one check at a time.
let inFlight: Promise<boolean> | null = null;

// Whether this server sells Walkthru Pro through the Kal Voe checkout, which
// is what offers a yearly price and the trial. null until the first answer.
// Kept for the page's life, so Settings opens with it already known.
let suiteCheckout: boolean | null = null;

export type HeldSuitePlan = { plan?: string; status: string; currentPeriodEnd: string | null; cancelAt: string | null; source?: string };
// The plan bought through the Kal Voe checkout, from the last check.
let heldPlan: HeldSuitePlan | null = null;
// Whether this person already had a plan or a trial: checkout gives one trial,
// so the button must not offer another.
let trialUsed = false;
const suiteCheckoutListeners = new Set<() => void>();

function setSuiteCheckout(next: boolean | null) {
  if (next === suiteCheckout) return;
  suiteCheckout = next;
  suiteCheckoutListeners.forEach((listener) => listener());
}

function subscribeSuiteCheckout(listener: () => void) {
  suiteCheckoutListeners.add(listener);
  return () => {
    suiteCheckoutListeners.delete(listener);
  };
}

export function useSuiteCheckout(): boolean | null {
  return useSyncExternalStore(subscribeSuiteCheckout, () => suiteCheckout, () => null);
}

export function useTrialUsed(): boolean {
  return useSyncExternalStore(subscribeSuiteCheckout, () => trialUsed, () => false);
}

function setTrialUsed(next: boolean) {
  if (next === trialUsed) return;
  trialUsed = next;
  suiteCheckoutListeners.forEach((listener) => listener());
}

function setHeldPlan(next: HeldSuitePlan | null) {
  if (JSON.stringify(next) === JSON.stringify(heldPlan)) return;
  heldPlan = next;
  suiteCheckoutListeners.forEach((listener) => listener());
}

const planDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** Survey's one line over the plans: when a trial turns into a charge, a payment failed, or the plan ends. */
export function suitePlanLine(plan: HeldSuitePlan | null): string | null {
  const line = planStateLine(plan);
  return line && plan?.source === "apple"
    ? `${line} Billed by Apple: change or cancel it on your iPhone, in Settings, your name, Subscriptions.`
    : line;
}

function planStateLine(plan: HeldSuitePlan | null): string | null {
  if (!plan) return null;
  if (plan.status === "past_due") {
    return plan.source === "apple" ? "Your last payment failed." : "Your last payment failed. Update your card in Manage Billing & Payments.";
  }
  // Whoever bought the whole Suite reads that name, not "Pro" alone.
  const suite = plan.plan === "suite";
  const name = suite ? "Kal Voe Suite" : "Pro";
  if (plan.status === "trialing" && plan.cancelAt) {
    return `Your ${name} trial is canceled. You keep ${suite ? "it" : "Pro"} until ${planDay(plan.cancelAt)} and won't be charged.`;
  }
  if (plan.status === "trialing" && plan.currentPeriodEnd) {
    return `${name} trial. You won't be charged if you cancel before ${planDay(plan.currentPeriodEnd)}.`;
  }
  if (plan.cancelAt) return `${name} plan. Ends ${planDay(plan.cancelAt)} and won't renew.`;
  if (plan.currentPeriodEnd) return `${name} plan. Renews ${planDay(plan.currentPeriodEnd)}.`;
  return null;
}

export function useSuitePlanLine(): string | null {
  return suitePlanLine(useSyncExternalStore(subscribeSuiteCheckout, () => heldPlan, () => null));
}

/** True while Apple bills this person's plan (KAL-1087): our billing page knows nothing of it. */
export function useBilledByApple(): boolean {
  return useSyncExternalStore(subscribeSuiteCheckout, () => heldPlan?.source === "apple", () => false);
}

export function resetSuitePlanSyncForTests() {
  heldPlan = null;
  trialUsed = false;
  inFlight = null;
  suiteCheckout = null;
}

type SyncDeps = {
  fetchImpl?: typeof fetch;
  refreshSession?: () => Promise<unknown>;
  reload?: () => void;
  wait?: (ms: number) => Promise<void>;
  search?: string;
  isCancelled?: () => boolean;
};

export async function runSuitePlanSync(deps: SyncDeps = {}): Promise<boolean> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const refreshSession =
    deps.refreshSession ?? (() => createBrowserSupabase().auth.refreshSession());
  const reload = deps.reload ?? (() => window.location.reload());
  const wait =
    deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const search = deps.search ?? window.location.search;
  const isCancelled = deps.isCancelled ?? (() => false);

  // Right after a checkout, Stripe's notice can reach billing a few seconds
  // after the buyer is sent back, so keep looking for a short while.
  const justPaid = new URLSearchParams(search).get("billing") === "success";
  const tries = justPaid ? TRIES_AFTER_CHECKOUT : 1;

  for (let attempt = 0; attempt < tries && !isCancelled(); attempt += 1) {
    if (attempt > 0) await wait(RETRY_DELAY_MS);
    try {
      const response = await fetchImpl("/api/billing/suite-sync", { method: "POST" });
      const body = (await response.json().catch(() => null)) as {
        changed?: boolean;
        configured?: boolean;
        suitePlan?: HeldSuitePlan | null;
        trialUsed?: boolean;
      } | null;
      // Before the button shows, so it never changes its word on screen.
      if (body?.trialUsed) setTrialUsed(true);
      setSuiteCheckout(body?.configured ?? suiteCheckout ?? false);
      if (body?.suitePlan !== undefined) setHeldPlan(body.suitePlan);
      if (isCancelled() || !body?.changed) continue;
      await refreshSession();
      if (!isCancelled()) reload();
      return true;
    } catch {
      // The plan check is best effort; the next visit tries again.
      setSuiteCheckout(suiteCheckout ?? false);
    }
  }
  return false;
}

export function useSuitePlanSync(enabled: boolean) {
  useEffect(() => {
    if (!enabled || inFlight) return;
    inFlight = runSuitePlanSync()
      .finally(() => {
        inFlight = null;
      });
  }, [enabled]);
}

/** The check that is running, if one is: true once it changed the plan. */
export function runningPlanSync(): Promise<boolean> | null {
  return inFlight;
}
