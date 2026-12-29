import {
  PLAN_CONFIGS,
  PRO_CLOUD_TIERS,
  type AccountPlan,
} from "@/lib/account-plan";

export type VisiblePlan = Extract<AccountPlan, "free" | "pro" | "enterprise">;

export type BillingCycle = "monthly" | "yearly";
/** Pro bought through the Kal Voe checkout: one price a month or a year, with
 * the trial. null where this server can't sell it that way. */
export type SuiteOffer = { cycle: BillingCycle; trialUsed?: boolean } | null;

// Walkthru Pro for a year, the price kalvoe.com sells (KAL-856): two months free.
const PRO_YEAR = { amount: "$120", was: "$144", save: "Save $24" };

export const PLAN_ORDER: VisiblePlan[] = ["free", "pro", "enterprise"];

export type PlanTierCardDetails = {
  featureLimit: string;
  transcription: string;
  storage: string;
  features: string[];
};

/** The hours kalvoe.com's pricing page names and the server holds people to. */
const hours = (count: number) => (count === 1 ? "1 hour" : `${count} hours`);
const gb = (plan: VisiblePlan) => `${PLAN_CONFIGS[plan].storageGb} GB`;

const PLAN_TIER_DETAILS: Record<VisiblePlan, PlanTierCardDetails> = {
  free: {
    featureLimit: "2 active documents / 1 template",
    transcription: `${PLAN_CONFIGS.free.cloudTranscriptionMinutes} minutes a month`,
    storage: gb("free"),
    features: [
      "Create documents",
      "Floor plans and images",
      "Default node placement",
      "Photos, video, notes, audio",
      "Basic playback",
      "One template",
    ],
  },
  pro: {
    featureLimit: "Unlimited personal",
    transcription: `${hours(PRO_CLOUD_TIERS[0].cloudHours)} a month`,
    storage: gb("pro"),
    features: [
      "Unlimited documents",
      "Templates + node styles",
      "Transcript + summary",
      "Actions + next steps",
      "Playback + exports",
    ],
  },
  enterprise: {
    featureLimit: "Unlimited team",
    transcription: `${hours(PLAN_CONFIGS.enterprise.cloudTranscriptionMinutes! / 60)} a month each`,
    storage: `${gb("enterprise")} a person`,
    features: [
      "Everything in Pro",
      "Team workspace",
      "Collaboration + roles",
      "Central projects",
      "Audit logs",
      "Branding + support",
    ],
  },
};

export function planTierCardDetails(plan: VisiblePlan): PlanTierCardDetails {
  return PLAN_TIER_DETAILS[plan];
}

/** The price as Survey's cards set it: the amount large, the rest small. */
export function planTierPrice(
  plan: VisiblePlan,
  offer: SuiteOffer = null,
): { amount: string; period: string; note?: string; was?: string } {
  if (plan === "pro" && offer?.cycle === "yearly")
    return { amount: PRO_YEAR.amount, period: "/year", was: PRO_YEAR.was, note: PRO_YEAR.save };
  if (plan === "pro") return { amount: PLAN_CONFIGS.pro.priceLabel.split("/")[0], period: "/month" };
  if (plan === "enterprise")
    return { amount: PLAN_CONFIGS.enterprise.priceLabel.split("/")[0], period: "/person/mo", note: PLAN_CONFIGS.enterprise.audience };
  return { amount: "$0", period: "/month" };
}

export function planTierFeatures(plan: VisiblePlan): string[] {
  const details = planTierCardDetails(plan);

  return [
    `Limits: ${details.featureLimit}`,
    `Transcription: ${details.transcription}`,
    `Storage: ${details.storage}`,
    ...details.features,
  ];
}

export function planTierCardState({
  accountPlan,
  isDeveloper,
  plan,
}: {
  accountPlan: AccountPlan;
  isDeveloper: boolean;
  plan: VisiblePlan;
}) {
  return {
    current: accountPlan === plan,
    recommended: plan === "pro" && accountPlan === "free",
    canUpgrade:
      (plan === "pro" && accountPlan === "free") ||
      (plan === "enterprise" && (accountPlan === "free" || accountPlan === "pro")),
    dimmed:
      isDeveloper || (accountPlan === "enterprise" && plan !== "enterprise"),
  };
}
