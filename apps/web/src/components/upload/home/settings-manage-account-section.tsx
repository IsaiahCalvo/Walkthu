"use client";

import { buttonClass } from "./home-control-classes";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { useState, useTransition } from "react";
import { NoteFold } from "@/components/ui/note-fold";
import { PLAN_CONFIGS, type AccountPlan } from "@/lib/account-plan";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { hasPhoneStore, phoneStore, walkthruPlansApi } from "@/lib/native-shell-store";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import PhonePlans from "@/vendor/survey-viewer/src/phonePlans/PhonePlans.jsx";
import type { SettingsUser } from "./home-types";
import { planTierFeatures } from "./settings-plan-picker-model";
import { PlanPickerSection, type BillingCycle } from "./settings-plan-picker";
import { UsagePanel } from "./settings-usage-panel";
import { runSuitePlanSync, useBilledByApple, useSuiteCheckout, useSuitePlanLine, useSuitePlanSync, useTrialUsed } from "./use-suite-plan-sync";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

/** The iPhone app's plans page has less room, and names what sets each apart (KAL-1087). */
const PHONE_PLAN_FEATURES = {
  pro: ["Unlimited documents", "Templates and node styles", "Transcript and summary", "Playback and exports"],
  suite: ["Survey Pro, Walkthru Pro and Plot", "One plan for all three apps"],
};

/** The plan by name and what it has, for the phone app, which never shows the
 * web's prices or its way to buy (Survey's native-plan-status card). */
function PlanName({ plan, company }: { plan: AccountPlan; company?: string }) {
  const features = plan === "developer" ? [] : planTierFeatures(plan);
  return (
    <div data-testid="native-plan-status" className="rounded-[10px] border border-[var(--border-strong)] bg-[var(--panel-well)] p-4">
      <p className="text-[14px] font-bold">{PLAN_CONFIGS[plan].name} plan</p>
      <p className="mt-1 text-[13px] text-[var(--text-3)]">{company ? `Through ${company}` : "Current plan"}</p>
      {features.length > 0 ? (
        <ul className="mt-4 space-y-2 border-t border-[var(--rule)] pt-4 text-[13px] leading-[1.45] text-[var(--text-2)]">
          {features.map((line) => (
            <li key={line} className="flex min-w-0 items-start gap-2">
              <span aria-hidden="true" className="text-[var(--accent)]">•</span>
              <span className="min-w-0">{line}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type BillingAnswer = { ok: true; url?: string } | { ok: false; reason: string };

const SUBSCRIPTION_TABS = [
  { id: "manage", label: "Manage subscription" },
  { id: "usage", label: "Usage" },
] as const;
type SubscriptionTab = (typeof SUBSCRIPTION_TABS)[number]["id"];

/** Survey's .account-subscription-tabs: two pressed-or-not buttons on a line. */
function SubscriptionTabs({ tab, onPick }: { tab: SubscriptionTab; onPick: (tab: SubscriptionTab) => void }) {
  return (
    <div className="mb-4 mt-1 flex gap-2 border-b border-[var(--border)]">
      {SUBSCRIPTION_TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={tab === id}
          data-plain-states=""
          onClick={() => onPick(id)}
          className={`-mb-px border-b-2 px-4 py-2 text-[13px] font-medium transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--hover-ground)] hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus)] active:bg-[var(--pressed-ground)] active:duration-0 pointer-coarse:min-h-[44px] ${
            tab === id
              ? "cursor-default border-b-[var(--accent)] text-[var(--ink)]"
              : "cursor-pointer border-b-transparent text-[var(--text-3)]"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function ManageAccountSection({
  user,
  workspace,
}: {
  user: SettingsUser;
  workspace: OrganizationWorkspace | null;
}) {
  const [pending, startBillingTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<SubscriptionTab>("manage");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  // A Company's bill is its owner's: other members see no billing button.
  const canManageBilling = workspace
    ? workspace.role === "owner"
    : user.accountPlan === "pro" || user.accountPlan === "enterprise";
  const isDeveloper = user.accountPlan === "developer";
  const [hidesBuying] = useState(() => purchaseUiHidden());

  // Opening Subscription checks the plan again (KAL-856); Home checks it
  // when Walkthru opens.
  useSuitePlanSync(!isDeveloper);
  const suiteCheckout = useSuiteCheckout();
  const trialUsed = useTrialUsed();
  const planLine = useSuitePlanLine();
  const billedByApple = useBilledByApple();
  // The iPhone app's own plans page, for whoever may buy or change a plan there.
  const [sellsHere] = useState(() => hasPhoneStore());
  const phonePlans = sellsHere && !workspace && (user.accountPlan === "free" || user.accountPlan === "pro");

  async function openBillingEndpoint(endpoint: "checkout" | "portal") {
    setError(null);
    startBillingTransition(async () => {
      let body: BillingAnswer;
      let status = 0;
      try {
        const response = await fetch(`/api/billing/${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body:
            endpoint === "checkout"
              ? JSON.stringify({ billingPlanId: "pro_50", cycle })
              : JSON.stringify({ organizationId: workspace?.id }),
        });
        status = response.status;
        body = (await response.json()) as BillingAnswer;
      } catch (err) {
        // Left uncaught, a lost connection takes the whole window down. An
        // answer that is no answer (a 500 page) is our fault, not theirs.
        setError(failureWords("Couldn’t open billing.", status ? { status } : err));
        return;
      }
      if (!body.ok) {
        setError(body.reason);
        return;
      }
      // Card details go on Stripe's own checkout page, never a page we host.
      if (body.url) window.location.href = body.url;
    });
  }

  if (tab === "usage") {
    return (
      <>
        <SubscriptionTabs tab={tab} onPick={setTab} />
        <UsagePanel />
      </>
    );
  }

  return (
    <>
      <SubscriptionTabs tab={tab} onPick={setTab} />

      <NoteFold note={error}>
        {(words) => (
          <div
            role="alert"
            className="mb-4 px-3 py-2 text-[13px]"
            style={{
              border: "1px solid var(--destructive)",
              borderRadius: 8,
              background: "color-mix(in srgb, var(--destructive) 10%, transparent)",
              color: "var(--ink)",
            }}
          >
            {words}
          </div>
        )}
      </NoteFold>

      {/* Survey's one quiet line, only for a fact the cards can't carry. */}
      {isDeveloper ? (
        <p className="mb-[14px] text-[12px] text-[var(--text-3)]">
          Developer account. Every paid feature works, with nothing to pay.
        </p>
      ) : planLine && user.accountPlan === "pro" && !workspace && !hidesBuying ? (
        <p className="mb-[14px] text-[12px] text-[var(--text-3)]">{planLine}</p>
      ) : null}

      {canManageBilling && !hidesBuying && !billedByApple ? (
        <div className="mb-4 text-center">
          <button
            type="button"
            onClick={() => openBillingEndpoint("portal")}
            disabled={pending}
            className={buttonClass("accent-outline", "md")}
          >
            <BusyLabel busy={pending} doing="Opening billing…">Manage Billing &amp; Payments</BusyLabel>
          </button>
        </div>
      ) : null}

      {phonePlans ? (
        <PhonePlans
          app="walkthru"
          store={phoneStore}
          api={walkthruPlansApi()}
          covered={user.accountPlan === "pro"}
          features={PHONE_PLAN_FEATURES}
          current={<PlanName plan={user.accountPlan} />}
          onChanged={() => void runSuitePlanSync()}
        />
      ) : hidesBuying ? <PlanName plan={user.accountPlan} company={workspace?.name} /> : null}

      {hidesBuying ? null : <PlanPickerSection
        accountPlan={user.accountPlan}
        pending={pending}
        cycle={cycle}
        suiteCheckout={suiteCheckout}
        trialUsed={trialUsed}
        onCycleChange={setCycle}
        onUpgrade={() => openBillingEndpoint("checkout")}
      />}
    </>
  );
}
