import { HomeIcon } from "./home-icons";
import { SETTINGS_BUTTON, SETTINGS_BUTTON_PRIMARY } from "./settings-row-primitives";
import {
  PLAN_CONFIGS,
  type AccountPlan,
} from "@/lib/account-plan";
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal-info";
import {
  PLAN_ORDER,
  planTierCardState,
  planTierFeatures,
  planTierPrice,
  type SuiteOffer,
  type VisiblePlan,
} from "./settings-plan-picker-model";

export function PlanTierCards({
  accountPlan,
  isDeveloper,
  pending,
  offer = null,
  onUpgrade,
}: {
  accountPlan: AccountPlan;
  isDeveloper: boolean;
  pending: boolean;
  offer?: SuiteOffer;
  onUpgrade: () => void;
}) {
  return (
    <div
      // Survey's .account-subscription-grid: the three cards share their rows,
      // so prices, dividers and buttons line up whichever card is longest; one
      // under the other where there is no room.
      className="grid w-full grid-cols-3 grid-rows-[auto_1fr_auto] gap-x-3 [@media(max-width:860px)]:grid-cols-1 [@media(max-width:860px)]:grid-rows-none [@media(max-width:860px)]:gap-3 phone:grid-cols-1"
    >
      {PLAN_ORDER.map((plan) => (
        <PlanTierCard
          key={plan}
          plan={plan}
          {...planTierCardState({ accountPlan, isDeveloper, plan })}
          pending={pending}
          isDeveloper={isDeveloper}
          offer={plan === "pro" && accountPlan === "free" ? offer : null}
          onUpgrade={onUpgrade}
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
  offer = null,
  onUpgrade,
}: {
  plan: VisiblePlan;
  current: boolean;
  recommended: boolean;
  canUpgrade: boolean;
  dimmed: boolean;
  pending: boolean;
  isDeveloper: boolean;
  offer?: SuiteOffer;
  onUpgrade: () => void;
}) {
  const name = PLAN_CONFIGS[plan].name;
  const { amount, period, note, was } = planTierPrice(plan, offer);

  return (
    <div data-plan-card={plan} data-current={current || undefined} className={PLAN_CARD} style={planCardStyle(current, dimmed)}>
      <div className="mb-4 border-b border-[var(--border)] pb-4">
        <div className="mb-1 flex items-baseline gap-1.5">
          <h3 className="whitespace-nowrap text-[14px] font-bold">{name}</h3>
          {recommended ? (
            <span className="rounded-full bg-[var(--accent-bg)] px-1.5 text-[11px] font-semibold leading-4 text-[color-mix(in_srgb,var(--accent)_85%,var(--ink))]">
              Recommended
            </span>
          ) : null}
        </div>
        <PlanPrice amount={amount} period={period} />
        {note ? (
          <p className="mt-1 text-[12px] text-[var(--text-3)]">
            {was ? <><s>{was}</s>{" "}</> : null}
            {note}
          </p>
        ) : null}
      </div>
      <FeatureList features={planTierFeatures(plan)} />
      <div className="flex flex-col gap-2">
        {current && !isDeveloper ? <CurrentPlanMark /> : null}
        {canUpgrade && plan === "enterprise" ? (
          <a
            href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=Kal%20Voe%20Enterprise`}
            data-state-control=""
            className={`${PLAN_SECONDARY} inline-flex items-center justify-center no-underline hover:bg-[var(--hover-ground)] active:bg-[var(--pressed-ground)]`}
          >
            Contact sales
          </a>
        ) : canUpgrade ? (
          <button type="button" onClick={onUpgrade} disabled={pending} className={PLAN_PRIMARY}>
            {pending
              ? "Opening…"
              : !offer || offer.trialUsed
                ? "Upgrade to Pro"
                : offer.cycle === "yearly" ? "Start annual trial" : "Start 7-day trial"}
          </button>
        ) : current && !isDeveloper ? null : (
          <button type="button" disabled className={PLAN_SECONDARY}>
            {isDeveloper ? "Developer account" : "Included in your plan"}
          </button>
        )}
      </div>
    </div>
  );
}

// Survey's .account-subscription-card: the current plan wears a 1px ring
// outside its own line, so its words stay on the other cards' lines.
const PLAN_CARD =
  "row-span-3 grid min-w-0 grid-rows-subgrid gap-y-0 rounded-[10px] border bg-[var(--surface-2)] p-4 text-[var(--ink)] [@media(max-width:860px)]:grid-rows-none";

function planCardStyle(current: boolean, dimmed: boolean) {
  return {
    borderColor: current ? "var(--border-strong)" : "var(--border)",
    boxShadow: current ? "0 0 0 1px var(--border-strong)" : undefined,
    opacity: dimmed ? 0.7 : 1,
  };
}

const PLAN_PRIMARY = `${SETTINGS_BUTTON_PRIMARY} min-h-[34px] w-full`;
const PLAN_SECONDARY = `${SETTINGS_BUTTON} min-h-[34px] w-full`;

function PlanPrice({ amount, period }: { amount: string; period: string }) {
  return (
    <p className="flex flex-wrap items-baseline gap-1">
      <span className="text-[24px] font-extrabold tracking-[-0.03em]">{amount}</span>
      <span className="text-[12px] text-[var(--text-3)]">{period}</span>
    </p>
  );
}

/** A mark, not a control: quiet words with a tick on a plain edge. */
function CurrentPlanMark() {
  return (
    <div className="flex min-h-[34px] select-none items-center justify-center gap-1.5 rounded-[6px] border border-[var(--border)] p-2 text-[12px] font-medium text-[var(--text-2)]">
      <HomeIcon name="check" size={14} style={{ width: 14, height: 14 }} />
      Current plan
    </div>
  );
}

function FeatureList({ features }: { features: string[] }) {
  return (
    <ul className="mb-5 text-[12px] leading-[1.4] text-[var(--text-3)]">
      {features.map((feature) => (
        <li key={feature} className="mb-2 flex min-w-0 items-start gap-2">
          <span aria-hidden="true" className="text-[var(--accent)]">•</span>
          <span className="min-w-0">{feature}</span>
        </li>
      ))}
    </ul>
  );
}
