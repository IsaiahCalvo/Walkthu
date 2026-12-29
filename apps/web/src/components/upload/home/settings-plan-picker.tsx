import type { ReactNode } from "react";
import type { AccountPlan } from "@/lib/account-plan";
import { Segment, SettingsBlock } from "./settings-controls";
import { PlanTierCards } from "./settings-plan-picker-cards";
import type { BillingCycle, SuiteOffer } from "./settings-plan-picker-model";

export type { BillingCycle, SuiteOffer, VisiblePlan } from "./settings-plan-picker-model";
export {
  PLAN_ORDER,
  planTierCardDetails,
  planTierCardState,
  planTierFeatures,
} from "./settings-plan-picker-model";
export { PlanTierCard, PlanTierCards } from "./settings-plan-picker-cards";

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
  accountPlan,
  pending,
  cycle = "monthly",
  suiteCheckout = false,
  trialUsed = false,
  onCycleChange,
  onUpgrade,
}: {
  accountPlan: AccountPlan;
  pending: boolean;
  cycle?: BillingCycle;
  /** Whether Pro is sold by the month or the year with the trial; null while
   * the server hasn't said, when the period row's place is kept empty. */
  suiteCheckout?: boolean | null;
  /** This person already had a plan or a trial, so checkout gives no other. */
  trialUsed?: boolean;
  onCycleChange?: (cycle: BillingCycle) => void;
  onUpgrade: () => void;
}) {
  const free = accountPlan === "free";
  const offer: SuiteOffer = free && suiteCheckout ? { cycle, trialUsed } : null;

  return (
    <SettingsBlock title="Plans" quietTitle showTopBorder={false}>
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
        isDeveloper={accountPlan === "developer"}
        pending={pending}
        offer={offer}
        onUpgrade={onUpgrade}
      />
    </SettingsBlock>
  );
}
