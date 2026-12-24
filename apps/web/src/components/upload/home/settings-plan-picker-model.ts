import {
  PLAN_CONFIGS,
  PRO_CLOUD_TIERS,
  type AccountPlan,
  type ProCloudTier,
} from "@/lib/account-plan";

export type PlanPickerView = "tiers" | "pro" | "enterprise";
export type VisiblePlan = Extract<AccountPlan, "free" | "pro" | "enterprise">;

export type BillingCycle = "monthly" | "yearly";
/** Pro bought through the Kal Voe checkout: one price a month or a year, with
 * the trial. null where this server can't sell it that way. */
export type SuiteOffer = { cycle: BillingCycle } | null;

// Walkthru Pro for a year, the price kalvoe.com sells (KAL-856): two months free.
const PRO_YEAR = { amount: "$120", was: "$144", save: "Save $24" };

export const PLAN_ORDER: VisiblePlan[] = ["free", "pro", "enterprise"];

export type PlanTierCardDetails = {
  featureLimit: string;
  transcription: string;
  storage: string;
  features: string[];
};

const PLAN_TIER_DETAILS: Record<VisiblePlan, PlanTierCardDetails> = {
  free: {
    featureLimit: "2 active documents / 1 template",
    transcription: "Depends on your account",
    storage: "2 GB",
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
    transcription: "Depends on your account",
    storage: "100 GB",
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
    transcription: "Depends on your account",
    storage: "Scales with team",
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

export function planPickerTitle(view: PlanPickerView): string {
  return view === "pro"
    ? "Choose Pro"
    : view === "enterprise"
      ? "Enterprise seats"
      : "Plans";
}

export function planPickerSubtitle(view: PlanPickerView): string {
  return view === "pro"
    ? "Pick a Pro plan. Cloud transcription and its limits depend on your account."
    : view === "enterprise"
      ? "You pay for each seat. AI use is billed on its own."
      : "What each plan includes.";
}

export function planTierCardDetails(plan: VisiblePlan): PlanTierCardDetails {
  return PLAN_TIER_DETAILS[plan];
}

/** The price as Survey's cards set it: the amount large, the rest small. Pro
 * has more than one size, so without one offer its card names the first one. */
export function planTierPrice(
  plan: VisiblePlan,
  offer: SuiteOffer = null,
): { amount: string; period: string; note?: string; was?: string } {
  if (plan === "pro" && offer?.cycle === "yearly")
    return { amount: PRO_YEAR.amount, period: "/year", was: PRO_YEAR.was, note: PRO_YEAR.save };
  if (plan === "pro" && offer) return { amount: PRO_CLOUD_TIERS[0].priceLabel.split("/")[0], period: "/month" };
  if (plan === "pro") return { amount: PRO_CLOUD_TIERS[0].priceLabel.split("/")[0], period: "/month and up" };
  if (plan === "enterprise") return { amount: "$20", period: "/user/mo", note: PLAN_CONFIGS.enterprise.audience };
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
      (plan === "pro" || plan === "enterprise") && accountPlan !== "developer",
    dimmed:
      isDeveloper || (accountPlan === "enterprise" && plan !== "enterprise"),
  };
}

export function proTierFeatures(tier: ProCloudTier): string[] {
  // Preserve the billing-tier input while interim copy remains entitlement-neutral.
  void tier;
  return [
    "Cloud transcription depends on your account",
    "Transcripts and summaries",
    "Talking points, action items, and next steps",
  ];
}

export function proTierDisplayName(tier: ProCloudTier): string {
  // Preserve the billing-tier input while interim copy remains entitlement-neutral.
  void tier;
  return "Pro";
}
