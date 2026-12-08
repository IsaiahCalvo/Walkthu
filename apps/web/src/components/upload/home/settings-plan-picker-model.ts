import {
  labelForBillingPlan,
  type AccountPlan,
  type BillingPlanId,
  type ProCloudTier,
} from "@/lib/account-plan";

export type PlanPickerView = "tiers" | "pro" | "enterprise";
export type VisiblePlan = Extract<AccountPlan, "free" | "pro" | "enterprise">;

export const PLAN_ORDER: VisiblePlan[] = ["free", "pro", "enterprise"];

export const CURRENT_PLAN_TRANSCRIPTION_COPY =
  "Cloud transcription availability and usage limits depend on account configuration. Server-local processing is available only when configured.";

export type PlanTierCardDetails = {
  featureLimit: string;
  transcription: string;
  storage: string;
  features: string[];
};

const PLAN_TIER_DETAILS: Record<VisiblePlan, PlanTierCardDetails> = {
  free: {
    featureLimit: "2 active documents / 1 template",
    transcription:
      "Cloud access depends on account; server-local when configured",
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
    transcription:
      "Cloud access depends on account; server-local when configured",
    storage: "100 GB",
    features: [
      "Unlimited documents",
      "Templates + node styles",
      "Transcription access by account configuration",
      "Transcript + summary",
      "Actions + next steps",
      "Playback + exports",
    ],
  },
  enterprise: {
    featureLimit: "Unlimited team",
    transcription:
      "Cloud access depends on account; server-local when configured",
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
    ? "Choose a Pro subscription. Transcription availability and usage limits depend on account configuration."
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
  // Preserve the billing-tier input while interim copy remains entitlement-neutral.
  void tier;
  return [
    "Cloud transcription availability depends on account configuration",
    "Server-local processing is available only when configured",
    "Transcripts and summaries",
    "Talking points, action items, and next steps",
  ];
}

export function proTierDisplayName(tier: ProCloudTier): string {
  // Preserve the billing-tier input while interim copy remains entitlement-neutral.
  void tier;
  return "Pro";
}

export function billingPlanDisplayLabel(id: BillingPlanId): string {
  return id.startsWith("pro_") ? "Pro" : labelForBillingPlan(id);
}
