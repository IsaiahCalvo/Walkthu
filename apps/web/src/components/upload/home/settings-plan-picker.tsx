import type {
  AccountPlan,
  BillingPlanId,
  ProCloudTier,
} from "@/lib/account-plan";
import { SettingsBlock } from "./settings-controls";
import {
  EnterpriseCheckoutPanel,
  PlanTierCards,
  ProTierCards,
} from "./settings-plan-picker-cards";
import {
  planPickerSubtitle,
  planPickerTitle,
  type PlanPickerView,
} from "./settings-plan-picker-model";

export type { PlanPickerView, VisiblePlan } from "./settings-plan-picker-model";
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

export function PlanPickerSection({
  view,
  accountPlan,
  billingPlanId,
  pending,
  companyName,
  hasWorkspace,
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
  onViewChange: (view: PlanPickerView) => void;
  onCompanyNameChange: (value: string) => void;
  onSelectProTier: (billingPlanId: ProCloudTier["id"]) => void;
  onStartEnterprise: () => void;
}) {
  const isDeveloper = accountPlan === "developer";

  return (
    <SettingsBlock
      title={planPickerTitle(view)}
      sub={planPickerSubtitle(view)}
      showTopBorder={false}
    >
      {view !== "tiers" ? (
        <button
          type="button"
          onClick={() => onViewChange("tiers")}
          className="mb-5 px-3 py-1.5 text-[13px] pointer-coarse:min-h-[44px] max-md:min-h-[44px]"
          style={{
            border: "1px solid var(--rule)",
            borderRadius: 8,
            background: "var(--paper-deep)",
            color: "var(--ink)",
          }}
        >
          Back to plans
        </button>
      ) : null}
      {view === "tiers" ? (
        <PlanTierCards
          accountPlan={accountPlan}
          isDeveloper={isDeveloper}
          pending={pending}
          onChoosePlan={onViewChange}
        />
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
