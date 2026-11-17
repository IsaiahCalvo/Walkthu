"use client";

import { useState, useTransition } from "react";
import { loadStripe } from "@stripe/stripe-js";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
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
}: {
  user: SettingsUser;
  workspace: OrganizationWorkspace | null;
}) {
  const [pending, startBillingTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [checkoutClientSecret, setCheckoutClientSecret] = useState<string | null>(null);
  const [stripePromise, setStripePromise] =
    useState<ReturnType<typeof loadStripe> | null>(null);
  const [planView, setPlanView] = useState<PlanPickerView>("tiers");
  const [companyName, setCompanyName] = useState(workspace?.name ?? "");
  const canManageBilling =
    user.accountPlan === "pro" || user.accountPlan === "enterprise";
  const isDeveloper = user.accountPlan === "developer";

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
                embedded: true,
                companyName: billingPlanId === "enterprise" ? companyName : undefined,
              })
            : JSON.stringify({ organizationId: workspace?.id }),
      });
      const body = (await response.json()) as
        | { ok: true; url?: string; clientSecret?: string }
        | { ok: false; reason: string };
      if (!body.ok) {
        setError(body.reason);
        return;
      }
      if (body.clientSecret) {
        const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
        if (!publishableKey) {
          setError("Stripe is not configured for checkout.");
          return;
        }
        setStripePromise(loadStripe(publishableKey));
        setCheckoutClientSecret(body.clientSecret);
        return;
      }
      if (body.url) window.location.href = body.url;
    });
  }

  return (
    <>
      <p
        className="mb-12 max-w-[56ch] text-[16px] leading-[1.5]"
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
              className="px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em]"
              style={{
                border: "1px solid var(--rule-strong)",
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
        />
      ) : null}

      <SettingsBlock
        title="Current plan"
        sub="Stripe manages paid subscriptions. Developer accounts bypass billing for testing."
      >
        <FieldRow label="Plan" hint="Access">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em]"
              style={{
                border: "1px solid var(--rule)",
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
                className="px-4 py-2 text-[13px] font-medium"
                style={{
                  border: "1px solid var(--rule)",
                  background: "var(--paper-deep)",
                  color: "var(--ink)",
                  opacity: pending ? 0.55 : 1,
                  cursor: pending ? "wait" : "pointer",
                }}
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
            background: "color-mix(in srgb, var(--destructive) 10%, transparent)",
            color: "var(--ink)",
          }}
        >
          {error}
        </div>
      ) : null}
      {checkoutClientSecret && stripePromise ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: "rgba(0,0,0,0.72)" }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="max-h-[90vh] w-full max-w-[720px] overflow-y-auto"
            style={{
              border: "1px solid var(--rule)",
              background: "var(--paper)",
            }}
          >
            <div
              className="flex items-center justify-between gap-3 px-5 py-4"
              style={{ borderBottom: "1px solid var(--rule)" }}
            >
              <h3 className="text-[15px] font-semibold">Checkout</h3>
              <button
                type="button"
                onClick={() => setCheckoutClientSecret(null)}
                className="px-3 py-1.5 text-[13px]"
                style={{
                  border: "1px solid var(--rule)",
                  background: "var(--paper-deep)",
                  color: "var(--ink)",
                }}
              >
                Close
              </button>
            </div>
            <div className="p-4">
              <EmbeddedCheckoutProvider
                stripe={stripePromise}
                options={{ clientSecret: checkoutClientSecret }}
              >
                <EmbeddedCheckout />
              </EmbeddedCheckoutProvider>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
