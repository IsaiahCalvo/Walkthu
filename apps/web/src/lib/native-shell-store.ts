// The App Store in Walkthru's iPhone app (KAL-1087). The phone's own module
// answers (packages/shared phone-web-shell.ts, "store"); what is sold and how a
// purchase goes is Survey's planRules.js, shared by both apps. A browser, an
// Android phone and an iPhone app from before this have no store.
import { useEffect } from "react";
import { STORE_METHODS, type StoreMethod } from "@walkthrough/shared";
import { runSuitePlanSync } from "@/components/upload/home/use-suite-plan-sync";
import { createClient } from "@/utils/supabase/client";
import { followPhoneStore, plansApi, type PhoneStore, type PlansApi } from "@/vendor/survey-viewer/src/phonePlans/planRules.js";
import { askNativeStore, nativeShellSells, onNativeStoreChange } from "./native-shell-window";
import { setPhonePlansOpen } from "./purchase-ui";

const isStoreMethod = (method: string): method is StoreMethod => (STORE_METHODS as readonly string[]).includes(method);

export const phoneStore: PhoneStore = {
  call: async (method, args = {}) => {
    if (!isStoreMethod(method)) throw new Error(`No store method ${method}`);
    return askNativeStore(method, args);
  },
  onChange: (listener) => onNativeStoreChange(listener),
};

export const hasPhoneStore = nativeShellSells;

let api: PlansApi | null = null;
/** Kal Voe billing, asked as the signed-in person. */
export function walkthruPlansApi(): PlansApi {
  api ??= plansApi(createClient(), async () => {
    const response = await fetch("/api/billing/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const body = (await response.json()) as { url?: string; reason?: string };
    if (!body.url) throw new Error(body.reason ?? "No billing address.");
    return body.url;
  });
  return api;
}

/** Keeps the iPhone app in step with the App Store while someone is signed in. */
export function usePhoneStore(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !hasPhoneStore()) return undefined;
    return followPhoneStore({
      app: "walkthru",
      store: phoneStore,
      api: walkthruPlansApi(),
      onPlan: () => void runSuitePlanSync(),
      onOpen: setPhonePlansOpen,
    });
  }, [enabled]);
}
