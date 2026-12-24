import type { ReactNode } from "react";
import type {
  AccountPlan,
  BillingPlanId,
  ProCloudTier,
} from "@/lib/account-plan";
import { Segment, SettingsBlock } from "./settings-controls";
import { SETTINGS_BUTTON_SM } from "./settings-row-primitives";
import {
  EnterpriseCheckoutPanel,
  PlanTierCards,
  ProTierCards,
} from "./settings-plan-picker-cards";
import {
  planPickerSubtitle,
  planPickerTitle,
  type BillingCycle,
  type PlanPickerView,
  type SuiteOffer,
} from "./settings-plan-picker-model";

export type { BillingCycle, PlanPickerView, SuiteOffer, VisiblePlan } from "./settings-plan-picker-model";
export {
  PLAN_ORDER,
  planPickerSubtitle,
  planPickerTitle,
  planTierCardDetails,
  planTierCardState,
  planTierFeatures,
  proTierFeatures,
} from "./settings-plan-picker-model";
export {
  EnterpriseCheckoutPanel,
  PlanTierCard,
  PlanTierCards,
  ProTierCard,
  ProTierCards,
} from "./settings-plan-picker-cards";

const BILLING_CYCLES: ReadonlyArray<{ id: BillingCycle; label: ReactNode }> = [
  { id: "monthly", label: "Monthly" },
  {
    id: "yearly",
    label: (
      <span className="inline-flex items-center gap-1.5">
        Annual{" "}
        <span className="rounded-[4px] bg-[var(--accent-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
          Save 17%
        </span>
      </span>
    ),
  },
];

export function PlanPickerSection({
  view,
  accountPlan,
  billingPlanId,
  pending,
  companyName,
  hasWorkspace,
  cycle = "monthly",
  suiteCheckout = false,
  onCycleChange,
  onStartTrial,
  onViewChange,
  onCompanyNameChange,
  onSelectProTier,
  onStartEnterprise,
}: {
  view: PlanPickerView;
  accountPlan: AccountPlan;
  billingPlanId: BillingPlanId;
  pending: boolean;
  companyName: string;
  hasWorkspace: boolean;
  cycle?: BillingCycle;
  /** Whether Pro is sold by the month or the year with the trial; null while
   * the server hasn't said, when the period row's place is kept empty. */
  suiteCheckout?: boolean | null;
  onCycleChange?: (cycle: BillingCycle) => void;
  onStartTrial?: () => void;
  onViewChange: (view: PlanPickerView) => void;
  onCompanyNameChange: (value: string) => void;
  onSelectProTier: (billingPlanId: ProCloudTier["id"]) => void;
  onStartEnterprise: () => void;
}) {
  const isDeveloper = accountPlan === "developer";
  const free = accountPlan === "free";
  const offer: SuiteOffer = free && suiteCheckout ? { cycle } : null;

  return (
    <SettingsBlock
      title={planPickerTitle(view)}
      sub={view === "tiers" ? undefined : planPickerSubtitle(view)}
      quietTitle={view === "tiers"}
      showTopBorder={false}
    >
      {view !== "tiers" ? (
        <button
          type="button"
          onClick={() => onViewChange("tiers")}
          className={`mb-4 ${SETTINGS_BUTTON_SM}`}
        >
          Back to plans
        </button>
      ) : null}
      {view === "tiers" ? (
        <>
          {free && suiteCheckout === null ? (
            <div aria-hidden="true" className="mb-9 h-[34px] pointer-coarse:h-[46px]" />
          ) : null}
          {offer ? (
            <div className="mb-9 flex justify-center">
              <Segment
                label="Billing period"
                value={cycle}
                onChange={(next) => onCycleChange?.(next)}
                disabled={pending}
                options={BILLING_CYCLES}
              />
            </div>
          ) : null}
          <PlanTierCards
            accountPlan={accountPlan}
            isDeveloper={isDeveloper}
            pending={pending}
            offer={offer}
            onChoosePlan={onViewChange}
            onStartTrial={onStartTrial}
          />
          {offer ? (
            // The card sells one Pro; the larger ones keep their own page.
            <div className="mt-4 text-center">
              <button type="button" disabled={pending} onClick={() => onViewChange("pro")} className={SETTINGS_BUTTON_SM}>
                See all Pro plans
              </button>
            </div>
          ) : null}
        </>
      ) : view === "pro" ? (
        <ProTierCards
          billingPlanId={billingPlanId}
          pending={pending}
          isDeveloper={isDeveloper}
          onSelectTier={onSelectProTier}
        />
      ) : (
        <EnterpriseCheckoutPanel
          companyName={companyName}
          hasWorkspace={hasWorkspace}
          pending={pending}
          isDeveloper={isDeveloper}
          onCompanyNameChange={onCompanyNameChange}
          onStartEnterprise={onStartEnterprise}
        />
      )}
    </SettingsBlock>
  );
}
