import {
  PLAN_CONFIGS,
  PRO_CLOUD_TIERS,
  type AccountPlan,
  type BillingPlanId,
  type ProCloudTier,
} from "@/lib/account-plan";
import {
  PLAN_ORDER,
  planTierCardState,
  planTierFeatures,
  proTierDisplayName,
  proTierFeatures,
  type PlanPickerView,
  type VisiblePlan,
} from "./settings-plan-picker-model";

export function PlanTierCards({
  accountPlan,
  isDeveloper,
  pending,
  onChoosePlan,
}: {
  accountPlan: AccountPlan;
  isDeveloper: boolean;
  pending: boolean;
  onChoosePlan: (view: Extract<PlanPickerView, "pro" | "enterprise">) => void;
}) {
  return (
    <div
      className="grid gap-4"
      style={{
        gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
        width: "100%",
      }}
    >
      {PLAN_ORDER.map((plan) => (
        <PlanTierCard
          key={plan}
          plan={plan}
          {...planTierCardState({ accountPlan, isDeveloper, plan })}
          pending={pending}
          isDeveloper={isDeveloper}
          onChoosePlan={onChoosePlan}
        />
      ))}
    </div>
  );
}

export function PlanTierCard({
  plan,
  current,
  recommended,
  canUpgrade,
  dimmed,
  pending,
  isDeveloper,
  onChoosePlan,
}: {
  plan: VisiblePlan;
  current: boolean;
  recommended: boolean;
  canUpgrade: boolean;
  dimmed: boolean;
  pending: boolean;
  isDeveloper: boolean;
  onChoosePlan: (view: Extract<PlanPickerView, "pro" | "enterprise">) => void;
}) {
  const config = PLAN_CONFIGS[plan];

  return (
    <div
      className="flex min-h-[440px] min-w-0 flex-col gap-4 p-4"
      style={{
        border: current ? "1px solid var(--accent)" : "1px solid var(--rule)",
        background: "var(--paper-deep)",
        opacity: dimmed ? 0.72 : 1,
      }}
    >
      <div className="min-h-[118px]">
        <div className="flex min-h-[28px] items-center justify-between gap-3">
          <h3 className="whitespace-nowrap text-[15px] font-semibold">
            {config.name}
          </h3>
          {current ? (
            <span
              className="px-2 py-1 font-mono text-[10px] uppercase"
              style={{
                border: "1px solid var(--accent)",
                color: "var(--ink-soft)",
              }}
            >
              Current
            </span>
          ) : null}
          {recommended ? (
            <span
              className="px-2 py-1 font-mono text-[10px] uppercase"
              style={{
                border: "1px solid var(--rule)",
                color: "var(--ink-muted)",
              }}
            >
              Recommended
            </span>
          ) : null}
        </div>
        {config.audience ? (
          <p
            className="mt-1 text-[13px] leading-[1.45]"
            style={{ color: "var(--ink-muted)" }}
          >
            {config.audience}
          </p>
        ) : null}
        <p className="mt-4 whitespace-nowrap text-[18px] font-semibold leading-none">
          {config.priceLabel}
        </p>
      </div>
      <FeatureList
        features={planTierFeatures(plan)}
        itemClassName="flex min-w-0 gap-2"
        textClassName="min-w-0"
      />
      {isDeveloper ? (
        <button
          type="button"
          disabled
          className="px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--rule)",
            background: "var(--paper)",
            color: "var(--ink-muted)",
            cursor: "not-allowed",
          }}
        >
          Developer Account
        </button>
      ) : current && plan === "free" ? (
        <button
          type="button"
          disabled
          className="px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ok)",
            background: "transparent",
            color: "var(--ink-soft)",
            cursor: "default",
          }}
        >
          Current Plan
        </button>
      ) : canUpgrade ? (
        <button
          type="button"
          onClick={() =>
            onChoosePlan(plan === "enterprise" ? "enterprise" : "pro")
          }
          disabled={pending}
          className="px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ink)",
            background: "var(--ink)",
            color: "var(--paper)",
            opacity: pending ? 0.55 : 1,
            cursor: pending ? "wait" : "pointer",
          }}
        >
          {pending
            ? "Opening..."
            : plan === "enterprise"
              ? current
                ? "Manage Enterprise"
                : "Start Enterprise"
              : current
                ? "Adjust Pro"
                : "Upgrade to Pro"}
        </button>
      ) : (
        <button
          type="button"
          disabled
          className="px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--rule)",
            background: "transparent",
            color: "var(--ink-quiet)",
            cursor: "not-allowed",
          }}
        >
          Included
        </button>
      )}
    </div>
  );
}

export function ProTierCards({
  billingPlanId,
  pending,
  isDeveloper,
  onSelectTier,
}: {
  billingPlanId: BillingPlanId;
  pending: boolean;
  isDeveloper: boolean;
  onSelectTier: (billingPlanId: ProCloudTier["id"]) => void;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {PRO_CLOUD_TIERS.map((tier) => (
        <ProTierCard
          key={tier.id}
          tier={tier}
          current={billingPlanId === tier.id}
          pending={pending}
          isDeveloper={isDeveloper}
          onSelectTier={onSelectTier}
        />
      ))}
    </div>
  );
}

export function ProTierCard({
  tier,
  current,
  pending,
  isDeveloper,
  onSelectTier,
}: {
  tier: ProCloudTier;
  current: boolean;
  pending: boolean;
  isDeveloper: boolean;
  onSelectTier: (billingPlanId: ProCloudTier["id"]) => void;
}) {
  return (
    <div
      className="flex min-h-[260px] flex-col gap-4 p-4"
      style={{
        border: current ? "1px solid var(--accent)" : "1px solid var(--rule)",
        background: "var(--paper-deep)",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold">
            {proTierDisplayName(tier)}
          </h3>
          <p
            className="mt-2 text-[18px] font-semibold leading-none"
            style={{ color: "var(--ink)" }}
          >
            {tier.priceLabel}
          </p>
        </div>
        {current ? (
          <span
            className="px-2 py-1 font-mono text-[10px] uppercase"
            style={{
              border: "1px solid var(--accent)",
              color: "var(--ink-soft)",
            }}
          >
            Current
          </span>
        ) : null}
      </div>
      <FeatureList
        features={proTierFeatures(tier)}
        itemClassName="flex gap-2"
      />
      <button
        type="button"
        onClick={() => onSelectTier(tier.id)}
        disabled={pending || isDeveloper || current}
        className="px-4 py-2 text-[13px] font-medium"
        style={{
          border: "1px solid var(--ink)",
          background: current ? "transparent" : "var(--ink)",
          color: current ? "var(--ink-soft)" : "var(--paper)",
          opacity: pending || isDeveloper ? 0.55 : 1,
          cursor: pending || isDeveloper || current ? "default" : "pointer",
        }}
      >
        {current ? "Current Plan" : pending ? "Opening..." : "Select"}
      </button>
    </div>
  );
}

function FeatureList({
  features,
  itemClassName,
  textClassName,
}: {
  features: string[];
  itemClassName: string;
  textClassName?: string;
}) {
  return (
    <ul
      className="flex-1 space-y-2 text-[12px] leading-[1.45]"
      style={{ color: "var(--ink-soft)" }}
    >
      {features.map((feature) => (
        <li key={feature} className={itemClassName}>
          <span style={{ color: "var(--ink-quiet)" }}>-</span>
          <span className={textClassName}>{feature}</span>
        </li>
      ))}
    </ul>
  );
}

export function EnterpriseCheckoutPanel({
  companyName,
  hasWorkspace,
  pending,
  isDeveloper,
  onCompanyNameChange,
  onStartEnterprise,
}: {
  companyName: string;
  hasWorkspace: boolean;
  pending: boolean;
  isDeveloper: boolean;
  onCompanyNameChange: (value: string) => void;
  onStartEnterprise: () => void;
}) {
  return (
    <div
      className="p-5"
      style={{
        border: "1px solid var(--rule)",
        background: "var(--paper-deep)",
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-semibold">Enterprise</h3>
          <p className="mt-2 text-[18px] font-semibold leading-none">
            $20/user/month
          </p>
          <p
            className="mt-3 max-w-[56ch] text-[13px] leading-[1.5]"
            style={{ color: "var(--ink-muted)" }}
          >
            Starts at 3 seats. Stripe handles the seat quantity at checkout;
            Claude/OpenAI overages are metered separately for Enterprise only.
          </p>
          {!hasWorkspace ? (
            <label className="mt-4 block">
              <span
                className="mb-1.5 block text-[12px]"
                style={{ color: "var(--ink-muted)" }}
              >
                Company name
              </span>
              <input
                value={companyName}
                onChange={(event) => onCompanyNameChange(event.target.value)}
                className="w-full max-w-[360px] px-3 py-2 text-[14px] focus:outline-none"
                style={{
                  background: "var(--paper)",
                  border: "1px solid var(--rule)",
                  color: "var(--ink)",
                }}
                placeholder="Calvo Electric"
              />
            </label>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onStartEnterprise}
          disabled={
            pending || isDeveloper || (!hasWorkspace && !companyName.trim())
          }
          className="px-4 py-2 text-[13px] font-medium"
          style={{
            border: "1px solid var(--ink)",
            background: "var(--ink)",
            color: "var(--paper)",
            opacity: pending || isDeveloper ? 0.55 : 1,
            cursor: pending || isDeveloper ? "wait" : "pointer",
          }}
        >
          {pending ? "Opening..." : "Start Enterprise"}
        </button>
      </div>
    </div>
  );
}
