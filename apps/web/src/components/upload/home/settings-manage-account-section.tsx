"use client";

import { buttonClass } from "./home-control-classes";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { useState, useTransition } from "react";
import { PLAN_CONFIGS, type AccountPlan, type BillingPlanId } from "@/lib/account-plan";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import type { SettingsUser } from "./home-types";
import {
  PlanPickerSection,
  type BillingCycle,
  type PlanPickerView,
} from "./settings-plan-picker";
import { UsagePanel } from "./settings-usage-panel";
import { useSuiteCheckout, useSuitePlanSync } from "./use-suite-plan-sync";

/** The plan by name, for the phone app (Survey's native-plan-status card). */
function PlanName({ plan, company }: { plan: AccountPlan; company?: string }) {
  return (
    <div data-testid="native-plan-status" className="rounded-[8px] p-4" style={{ border: "1px solid var(--border-strong)" }}>
      <p className="text-[14px] font-bold">{PLAN_CONFIGS[plan].name}</p>
      <p className="mt-1 text-[12px] text-[var(--text-3)]">{company ? `Through ${company}` : "Current plan"}</p>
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
  const [planView, setPlanView] = useState<PlanPickerView>("tiers");
  const [tab, setTab] = useState<SubscriptionTab>("manage");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [companyName, setCompanyName] = useState(workspace?.name ?? "");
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

  async function openBillingEndpoint(
    endpoint: "checkout" | "portal",
    billingPlanId: BillingPlanId = "pro_50",
    billingCycle?: BillingCycle,
  ) {
    setError(null);
    startBillingTransition(async () => {
      let body: BillingAnswer;
      let status = 0;
      try {
        const response = await fetch(`/api/billing/${endpoint}`, {
          method: "POST",
          headers:
            endpoint === "checkout" || endpoint === "portal"
              ? { "Content-Type": "application/json" }
              : undefined,
          body:
            endpoint === "checkout"
              ? JSON.stringify({
                  billingPlanId,
                  cycle: billingCycle,
                  companyName: billingPlanId === "enterprise" ? companyName : undefined,
                })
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

      {error ? (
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
          {error}
        </div>
      ) : null}

      {/* Survey's one quiet line, only for a fact the cards can't carry. */}
      {isDeveloper ? (
        <p className="mb-[14px] text-[12px] text-[var(--text-3)]">
          Developer account. Every paid feature works, with nothing to pay.
        </p>
      ) : null}

      {canManageBilling && !hidesBuying ? (
        <div className="mb-4 text-center">
          <button
            type="button"
            onClick={() => openBillingEndpoint("portal")}
            disabled={pending}
            className={buttonClass("accent-outline", "md")}
          >
            {pending ? "Opening billing…" : "Manage Billing & Payments"}
          </button>
        </div>
      ) : null}

      {hidesBuying ? <PlanName plan={user.accountPlan} company={workspace?.name} /> : null}

      {hidesBuying ? null : <PlanPickerSection
        view={planView}
        accountPlan={user.accountPlan}
        billingPlanId={user.billingPlanId}
        pending={pending}
        companyName={companyName}
        hasWorkspace={Boolean(workspace)}
        cycle={cycle}
        suiteCheckout={suiteCheckout}
        onCycleChange={setCycle}
        onStartTrial={() => openBillingEndpoint("checkout", "pro_50", cycle)}
        onViewChange={setPlanView}
        onCompanyNameChange={setCompanyName}
        onSelectProTier={(billingPlanId) =>
          openBillingEndpoint("checkout", billingPlanId)
        }
        onStartEnterprise={() => openBillingEndpoint("checkout", "enterprise")}
      />}
    </>
  );
}
