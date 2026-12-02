"use client";

import { buttonClass } from "./home-control-classes";
import { useEffect, useState, useTransition } from "react";
import { createClient as createBrowserSupabase } from "@/utils/supabase/client";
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

  // A Walkthru Pro or Kal Voe Suite plan bought on kalvoe.com, or through the
  // checkout below, is turned on here (KAL-856). When the server changes the
  // plan, a fresh session carries it, and the page reloads to show it.
  useEffect(() => {
    if (isDeveloper) return;
    let cancelled = false;
    // Right after a checkout, Stripe's notice can reach billing a few seconds
    // after the buyer is sent back, so keep looking for a short while.
    const justPaid =
      new URLSearchParams(window.location.search).get("billing") === "success";
    const tries = justPaid ? 6 : 1;
    void (async () => {
      for (let attempt = 0; attempt < tries && !cancelled; attempt += 1) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 3000));
        try {
          const response = await fetch("/api/billing/suite-sync", { method: "POST" });
          const body = (await response.json().catch(() => null)) as { changed?: boolean } | null;
          if (cancelled || !body?.changed) continue;
          await createBrowserSupabase().auth.refreshSession();
          if (!cancelled) window.location.reload();
          return;
        } catch {
          // The plan check is best effort; the next visit tries again.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDeveloper]);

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
        className="mb-2 max-w-[60ch] text-[12px] leading-[1.5]"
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
        sub="Stripe manages paid subscriptions. Developer accounts bypass billing for testing."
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
        <FieldRow label="Billing" hint="Stripe">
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
        </FieldRow>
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
