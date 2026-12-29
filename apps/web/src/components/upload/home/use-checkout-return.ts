"use client";

import { useEffect, useRef } from "react";
import type { AccountPlan } from "@/lib/account-plan";
import { runningPlanSync } from "./use-suite-plan-sync";

function forgetCheckoutReturn() {
  const url = new URL(window.location.href);
  url.searchParams.delete("billing");
  url.searchParams.delete("session_id");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

/**
 * Back from the checkout: says once that the plan is on, then takes
 * ?billing= off the address so a reload doesn't say it again. While the plan
 * is still Free the address keeps it, because the plan check above reloads the
 * page when the plan turns on. Call it after useSuitePlanSync.
 */
export function useCheckoutReturn(plan: AccountPlan, say: (text: string) => void) {
  const sayRef = useRef(say);
  useEffect(() => {
    sayRef.current = say;
  });
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("billing");
    if (result === "cancelled") forgetCheckoutReturn();
    if (result !== "success") return;
    if (plan !== "free") {
      forgetCheckoutReturn();
      sayRef.current(`Your ${plan === "enterprise" ? "Enterprise" : "Pro"} plan is on.`);
      return;
    }
    let stopped = false;
    void Promise.resolve(runningPlanSync()).then((changed) => {
      if (stopped || changed) return;
      forgetCheckoutReturn();
      sayRef.current("Checkout is done. Your plan turns on in a few minutes.");
    });
    return () => {
      stopped = true;
    };
  }, [plan]);
}
