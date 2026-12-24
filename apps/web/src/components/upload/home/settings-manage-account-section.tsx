"use client";

import { buttonClass } from "./home-control-classes";
import { useState, useTransition } from "react";
import { PLAN_CONFIGS, type AccountPlan, type BillingPlanId } from "@/lib/account-plan";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import type { SettingsUser } from "./home-types";
import { EnterpriseWorkspaceSection } from "./settings-enterprise-workspace-section";
import {
  PlanPickerSection,
  type PlanPickerView,
} from "./settings-plan-picker";
import { useSuitePlanSync } from "./use-suite-plan-sync";

/** The plan by name, for the phone app (Survey's native-plan-status card). */
function PlanName({ plan, company }: { plan: AccountPlan; company?: string }) {
  return (
    <div data-testid="native-plan-status" className="rounded-[8px] p-4" style={{ border: "1px solid var(--border-strong)" }}>
      <p className="text-[14px] font-bold">{PLAN_CONFIGS[plan].name}</p>
      <p className="mt-1 text-[12px] text-[var(--text-3)]">{company ? `Through ${company}` : "Current plan"}</p>
    </div>
  );
}

export function ManageAccountSection({
  user,
  workspace,
  onWorkspaceChanged,
}: {
  user: SettingsUser;
  workspace: OrganizationWorkspace | null;
  onWorkspaceChanged?: () => Promise<void> | void;
}) {
  const [pending, startBillingTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [planView, setPlanView] = useState<PlanPickerView>("tiers");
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

  async function openBillingEndpoint(
    endpoint: "checkout" | "portal",
    billingPlanId: BillingPlanId = "pro_50",
  ) {
    setError(null);
    startBillingTransition(async () => {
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
                companyName: billingPlanId === "enterprise" ? companyName : undefined,
              })
            : JSON.stringify({ organizationId: workspace?.id }),
      });
      const body = (await response.json()) as
        | { ok: true; url?: string }
        | { ok: false; reason: string };
      if (!body.ok) {
        setError(body.reason);
        return;
      }
      // Card details go on Stripe's own checkout page, never a page we host.
      if (body.url) window.location.href = body.url;
    });
  }

  return (
    <>
      {/* Survey's one quiet line, only for a fact the cards can't carry. */}
      {isDeveloper ? (
        <p className="mb-[14px] text-[12px] text-[var(--text-3)]">
          Developer account. Every paid feature works, with nothing to pay.
        </p>
      ) : null}

      {workspace ? (
        <EnterpriseWorkspaceSection
          workspace={workspace}
          onWorkspaceChanged={onWorkspaceChanged}
        />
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
        onViewChange={setPlanView}
        onCompanyNameChange={setCompanyName}
        onSelectProTier={(billingPlanId) =>
          openBillingEndpoint("checkout", billingPlanId)
        }
        onStartEnterprise={() => openBillingEndpoint("checkout", "enterprise")}
      />}

      {error ? (
        <div
          role="alert"
          className="mt-6 px-3 py-2 text-[13px]"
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
    </>
  );
}
