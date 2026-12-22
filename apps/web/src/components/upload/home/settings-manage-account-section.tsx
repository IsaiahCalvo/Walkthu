"use client";

import { buttonClass } from "./home-control-classes";
import { useState, useTransition } from "react";
import type { BillingPlanId } from "@/lib/account-plan";
import type { OrganizationWorkspace } from "@/lib/organizations";
import type { SettingsUser } from "./home-types";
import { EnterpriseWorkspaceSection } from "./settings-enterprise-workspace-section";
import { FieldDesc, FieldRow, SettingsBlock } from "./settings-controls";
import { MANAGE_ACCOUNT_INTRO_COPY } from "./settings-controls-model";
import {
  PlanPickerSection,
  type PlanPickerView,
} from "./settings-plan-picker";
import {
  billingPlanDisplayLabel,
  CURRENT_PLAN_TRANSCRIPTION_COPY,
} from "./settings-plan-picker-model";
import { useSuitePlanSync } from "./use-suite-plan-sync";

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
  const canManageBilling =
    user.accountPlan === "pro" || user.accountPlan === "enterprise";
  const isDeveloper = user.accountPlan === "developer";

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
      <p
        className="mb-4 max-w-[60ch] text-[12px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        {MANAGE_ACCOUNT_INTRO_COPY}
      </p>

      {isDeveloper ? (
        <div
          className="mb-8 p-4"
          style={{
            // A note, not a success: green says only "done" or "synced".
            border: "1px solid var(--rule-strong)",
            borderRadius: 8,
            background: "var(--paper-deep)",
            color: "var(--ink)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[14px] font-semibold">
                Developer account active
              </div>
              <div
                className="mt-1 text-[12.5px] leading-[1.45]"
                style={{ color: "var(--ink-soft)" }}
              >
                This account can test every paid feature without Stripe billing.
              </div>
            </div>
            <span
              className="px-3 py-2 text-[12px]"
              style={{
                border: "1px solid var(--rule-strong)",
                borderRadius: 8,
                background: "var(--paper)",
                color: "var(--ink-soft)",
              }}
            >
              Developer
            </span>
          </div>
        </div>
      ) : null}

      {workspace ? (
        <EnterpriseWorkspaceSection
          workspace={workspace}
          pending={pending}
          onOpenBilling={() => openBillingEndpoint("portal")}
          onWorkspaceChanged={onWorkspaceChanged}
        />
      ) : null}

      <SettingsBlock
        title="Current plan"
        sub={isDeveloper ? "Developer accounts aren’t billed." : "Stripe takes the payment for a paid plan."}
      >
        <FieldRow label="Plan" hint="Access">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="px-3 py-2 text-[12px]"
              style={{
                border: "1px solid var(--rule)",
                borderRadius: 8,
                background: "var(--paper-deep)",
                color: "var(--ink-soft)",
              }}
            >
              {billingPlanDisplayLabel(user.billingPlanId)}
            </span>
            <FieldDesc>
              {CURRENT_PLAN_TRANSCRIPTION_COPY}
            </FieldDesc>
          </div>
        </FieldRow>
        {/* A Free account has nothing to bill, so no empty row. */}
        {canManageBilling || isDeveloper ? <FieldRow label="Billing" hint="Stripe">
          <div className="flex flex-wrap gap-3">
            {canManageBilling ? (
              <button
                type="button"
                onClick={() => openBillingEndpoint("portal")}
                disabled={pending}
                className={buttonClass("ghost", "md")}
              >
                {pending ? "Opening..." : "Manage billing"}
              </button>
            ) : null}
            {user.accountPlan === "developer" ? (
              <FieldDesc>Developer accounts do not use Stripe billing.</FieldDesc>
            ) : null}
          </div>
        </FieldRow> : null}
      </SettingsBlock>

      <PlanPickerSection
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
      />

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
