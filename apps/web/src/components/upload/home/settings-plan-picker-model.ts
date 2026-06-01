import type { AccountPlan, ProCloudTier } from "@/lib/account-plan";

export type PlanPickerView = "tiers" | "pro" | "enterprise";
export type VisiblePlan = Extract<AccountPlan, "free" | "pro" | "enterprise">;

export const PLAN_ORDER: VisiblePlan[] = ["free", "pro", "enterprise"];

export type PlanTierCardDetails = {
  featureLimit: string;
  transcription: string;
  storage: string;
  features: string[];
};

const PLAN_TIER_DETAILS: Record<VisiblePlan, PlanTierCardDetails> = {
  free: {
    featureLimit: "2 walks / 1 template",
    transcription: "60 cloud minutes/month",
    storage: "2 GB",
    features: [
      "Create walkthroughs",
      "Floor plans and images",
      "Default node placement",
      "Photos, video, notes, audio",
      "Basic playback",
      "One template",
    ],
  },
  pro: {
    featureLimit: "Unlimited personal",
    transcription: "Cloud + offline",
    storage: "100 GB",
    features: [
      "Unlimited walkthroughs",
      "Templates + node styles",
      "Cloud transcription",
      "Transcript + summary",
      "Actions + next steps",
      "Playback + exports",
    ],
  },
  enterprise: {
    featureLimit: "Unlimited team",
    transcription: "Team cloud + offline",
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
      : "Tier list";
}

export function planPickerSubtitle(view: PlanPickerView): string {
  return view === "pro"
    ? "Pick the monthly cloud transcription amount that fits your work."
    : view === "enterprise"
      ? "Enterprise is billed per seat, with dynamic AI usage metered separately."
      : "A visual breakdown of what each account level unlocks.";
}

export function planTierCardDetails(plan: VisiblePlan): PlanTierCardDetails {
  return PLAN_TIER_DETAILS[plan];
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
  return [
    `${tier.cloudHours} cloud transcription hours per month`,
    `${tier.maxTranscriptionHours} hour max per transcription`,
    "Offline transcription pack included",
    "Summaries, talking points, action items, and next steps",
  ];
}
