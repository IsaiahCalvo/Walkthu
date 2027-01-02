"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { getAccountUsageAction } from "@/app/actions/account-actions";
import { SuiteIcon } from "@/components/ui/suite-icon";
import { PLAN_CONFIGS } from "@/lib/account-plan";
import { freeUsageNote, usageBytesLabel, usagePercent, type AccountUsage, type UsageCount } from "@/lib/account-usage";
import { getMyCompany, type Company } from "@/lib/company";
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal-info";
import { hasPhoneStore, phoneStore, walkthruPlansApi } from "@/lib/native-shell-store";
import { plansPageHidden, purchaseUiHidden } from "@/lib/purchase-ui";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { iconCheck } from "@/vendor/survey-look/suiteIcons";
import PhonePlans from "@/vendor/survey-viewer/src/phonePlans/PhonePlans.jsx";
import { PLAN_ORDER, planFeatures, planPrice, type BillingCycle, type SuiteOffer, type VisiblePlan } from "./settings-plan-picker-model";
import { Button, Empty, Failed, LinkButton, Part, Row, Segments, useSettings, Waiting } from "./settings-rows";
import { runSuitePlanSync, suitePlanLine, useBilledByApple, useHeldPlan, useSuiteCheckout, useSuitePlanSync, useTrialUsed } from "./use-suite-plan-sync";

/** The iPhone app's plans page has less room, and names what sets each apart (KAL-1087). */
const PHONE_PLAN_FEATURES = {
  pro: ["Unlimited documents", "Templates and node styles", "Transcript and summary", "Playback and exports"],
  suite: ["Survey Pro, Walkthru Pro and Plot", "One plan for all three apps"],
};

type BillingAnswer = { ok: true; url?: string } | { ok: false; reason: string };

/**
 * Settings > Plan and billing, as Survey's SettingsPlan.jsx (KAL-1088): the
 * plan in words with its one button, cards and invoices, what is used of it,
 * and the plans to pick from. The store apps never show the web's prices or
 * its way to buy (lib/purchase-ui.ts); the iPhone app has its own plans page.
 */
export function PlanPage() {
  const { user } = useSettings();
  return user ? <MyPlan plan={user.accountPlan} /> : null;
}

function MyPlan({ plan }: { plan: keyof typeof PLAN_CONFIGS }) {
  const { fail, showValue } = useSettings();
  const [opening, setOpening] = useState<"" | "checkout" | "portal">("");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [hidesBuying] = useState(() => purchaseUiHidden());
  const [sellsHere] = useState(() => hasPhoneStore());
  // A paid company seat is the company's to change, not this person's.
  const [company, setCompany] = useState<Company | null>(null);
  useEffect(() => {
    let live = true;
    // Best effort: no answer only means no line about it.
    getMyCompany().then((mine) => { if (live) setCompany(mine); }, () => {});
    return () => { live = false; };
  }, []);

  // Opening this page checks the plan again (KAL-856); Home checks it when Walkthru opens.
  useSuitePlanSync(plan !== "developer");
  const suiteCheckout = useSuiteCheckout();
  const trialUsed = useTrialUsed();
  const held = useHeldPlan();
  const billedByApple = useBilledByApple();
  const seatOf = plan === "enterprise" && company?.my_seat_paid ? company.name : "";
  const paid = plan === "pro" || plan === "enterprise";
  const phonePlans = sellsHere && (plan === "free" || plan === "pro");
  const name = plan === "pro" && held?.plan === "suite" ? "Kal Voe Suite" : PLAN_CONFIGS[plan].name;
  useEffect(() => { showValue("plan-current", name); }, [name, showValue]);

  async function openBilling(endpoint: "checkout" | "portal") {
    if (opening) return;
    fail("");
    setOpening(endpoint);
    let status = 0;
    try {
      const response = await fetch(`/api/billing/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(endpoint === "checkout" ? { billingPlanId: "pro_50", cycle } : {}),
      });
      status = response.status;
      const answer = (await response.json()) as BillingAnswer;
      if (!answer.ok) fail(answer.reason);
      // Card details go on Stripe's own checkout page, never a page we host.
      else if (answer.url) window.location.href = answer.url;
    } catch (error) {
      // An answer that is no answer (a 500 page) is our fault, not theirs.
      fail(failureWords("Couldn’t open billing.", status ? { status } : error));
    } finally {
      setOpening("");
    }
  }

  const line = plan === "developer" ? "Every paid feature, with nothing to pay."
    : seatOf ? `Through ${seatOf}, which pays for your seat.`
      : plan === "pro" ? suitePlanLine(held) : null;
  const hasPortal = paid && !seatOf && !billedByApple && !hidesBuying;
  const usage = <Usage />;
  return (
    <>
      <Part>
        <Row id="plan-current" line={line} state={name}>
          {hasPortal ? <Button busy={opening === "portal"} disabled={Boolean(opening)} doing="Opening…" onClick={() => void openBilling("portal")}>Change or cancel</Button> : null}
        </Row>
        {hidesBuying ? null : hasPortal ? (
          <Row id="plan-billing" line="On our payment page, at Stripe."><Button disabled={Boolean(opening)} aria-label="Open cards and invoices" onClick={() => void openBilling("portal")}>Open</Button></Row>
        ) : <Row id="plan-billing" state={billedByApple ? "With Apple" : seatOf ? `With ${seatOf}` : "Nothing to pay"} />}
      </Part>
      {/* The iPhone app's two ways to pay must come into sight together, so
          there the plans stand over the usage (KAL-1087, Apple's rule). */}
      {phonePlans ? null : usage}
      {phonePlans ? (
        <PhonePlans app="walkthru" store={phoneStore} api={walkthruPlansApi()} covered={plan === "pro"} features={PHONE_PLAN_FEATURES} current={null} onChanged={() => void runSuitePlanSync()} />
      ) : hidesBuying ? (
        plan === "developer" ? null : <Part title="What you have"><Features plan={plan} /></Part>
      ) : (
        <section className="kvset-part" aria-label="Plans">
          <div className="kvset-heading min-h-7">
            <h3 style={{ font: "inherit" }}>Plans</h3>
            {plan === "free" && suiteCheckout ? (
              <Segments
                label="Billing period" value={cycle} onChange={setCycle} disabled={Boolean(opening)}
                options={[{ value: "monthly", label: "Monthly" }, { value: "yearly", label: "Annual, save 17%" }]}
              />
            ) : null}
          </div>
          <div className="kvset-plans">
            {PLAN_ORDER.map((one) => (
              <PlanCard key={one} plan={one} current={one === plan} recommended={one === "pro" && plan === "free"} offer={plan === "free" && suiteCheckout ? { cycle, trialUsed } : null}>
                {plan === "developer" || PLAN_ORDER.indexOf(one) < PLAN_ORDER.indexOf(plan) ? "Included in your plan"
                  : one === "enterprise" ? <LinkButton here href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=Kal%20Voe%20Enterprise`}>Contact sales</LinkButton>
                    : (
                      <Button kind="accent" disabled={Boolean(opening)} busy={opening === "checkout"} doing="Opening…" onClick={() => void openBilling("checkout")}>
                        {!suiteCheckout || trialUsed ? "Upgrade to Pro" : cycle === "yearly" ? "Start annual trial" : "Start 7-day trial"}
                      </Button>
                    )}
              </PlanCard>
            ))}
          </div>
        </section>
      )}
      {phonePlans ? usage : null}
    </>
  );
}

const Features = ({ plan }: { plan: VisiblePlan }) => <ul className="kvset-plan__list">{planFeatures(plan).map((feature) => <li key={feature}>{feature}</li>)}</ul>;

/** One plan. Its foot is the button, a plain word, or the mark that it is theirs. */
function PlanCard({ plan, current, recommended, offer, children }: { plan: VisiblePlan; current: boolean; recommended: boolean; offer: SuiteOffer; children: ReactNode }) {
  const { amount, per, note } = planPrice(plan, offer);
  return (
    <div className="kvset-plan" data-plan-card={plan} data-current={current || undefined}>
      <div className="kvset-plan__name">{PLAN_CONFIGS[plan].name}{recommended ? <span className="kvset-plan__tag">Recommended</span> : null}</div>
      <div className="kvset-plan__price">{amount}{per ? <span>{per}</span> : null}</div>
      <div className="kvset-plan__note">{note}</div>
      <Features plan={plan} />
      <div className="kvset-plan__foot">
        {current ? <span className="kvset-plan__mine"><SuiteIcon icon={iconCheck} size={14} />Your plan</span>
          : typeof children === "string" ? <span className="kvset-plan__mine">{children}</span> : children}
      </div>
    </div>
  );
}

/** What the plan allows and how much of it is used, counted by the server the way its own limits are. */
function Usage() {
  const [usage, setUsage] = useState<AccountUsage | "loading" | "failed">("loading");
  const asked = useRef(0);
  const load = useCallback(async () => {
    const ask = ++asked.current;
    const answer = await getAccountUsageAction().catch(() => null);
    if (ask === asked.current) setUsage(answer ?? "failed");
  }, []);
  useEffect(() => {
    void load();
    return () => { asked.current += 1; };
  }, [load]);
  const note = typeof usage === "string" || plansPageHidden() ? null : freeUsageNote(usage);
  return (
    <Part title="Usage" data-setting="plan-usage">
      {usage === "loading" ? <Waiting rows={3} label="Loading usage…" />
        : usage === "failed" ? <Failed onRetry={() => { setUsage("loading"); void load(); }}>Could not load usage.</Failed>
          : (
            <>
              <UsageRow label="Documents" count={usage.documents} />
              <UsageRow label="Templates" count={usage.templates} />
              <UsageRow label="Online storage" count={usage.storageBytes} format={usageBytesLabel} />
              {note ? <Row name={note} line={`Pro has unlimited documents and templates, and ${PLAN_CONFIGS.pro.storageGb} GB of storage.`} /> : null}
              <Empty>Archived documents don’t count. Storage counts the plans, photos, videos and audio you add.</Empty>
            </>
          )}
    </Part>
  );
}

function UsageRow({ label, count, format = String }: { label: string; count: UsageCount; format?: (value: number) => string }) {
  const percent = usagePercent(count);
  return (
    <div className="kvset-row">
      <div className="kvset-words">
        <div className="kvset-name">{label}</div>
        {count.limit === null ? null : (
          <div className="kvset-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <span style={{ width: `${percent}%`, background: percent >= 90 ? "var(--destructive)" : percent >= 75 ? "var(--warn)" : undefined }} />
          </div>
        )}
      </div>
      <div className="kvset-control"><span className={`kvset-state${percent >= 90 ? " is-bad" : ""}`}>{format(count.used)}{count.limit === null ? ", no limit" : ` of ${format(count.limit)}`}</span></div>
    </div>
  );
}
