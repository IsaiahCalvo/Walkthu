export type AccountPlan = "free" | "pro" | "enterprise" | "developer";
export type BillingPlanId =
  | "free"
  | "pro_50"
  | "pro_75"
  | "pro_100"
  | "pro_150"
  | "enterprise"
  | "developer";

export type PlanConfig = {
  id: AccountPlan;
  name: string;
  priceLabel: string;
  audience: string;
  activeWalkthroughLimit: number | null;
  templateLimit: number | null;
  cloudTranscriptionMinutes: number | null;
  storageGb: number | null;
  dynamicAiUsageBilling: boolean;
  minimumSeats?: number;
  features: string[];
};

export const DEFAULT_ACCOUNT_PLAN: AccountPlan = "free";
export const DEFAULT_BILLING_PLAN_ID: BillingPlanId = "free";

const ACCOUNT_PLANS = new Set<AccountPlan>([
  "free",
  "pro",
  "enterprise",
  "developer",
]);
const BILLING_PLAN_IDS = new Set<BillingPlanId>([
  "free",
  "pro_50",
  "pro_75",
  "pro_100",
  "pro_150",
  "enterprise",
  "developer",
]);

export function parseAccountPlan(raw: unknown): AccountPlan {
  return ACCOUNT_PLANS.has(raw as AccountPlan)
    ? (raw as AccountPlan)
    : DEFAULT_ACCOUNT_PLAN;
}

export function parseBillingPlanId(raw: unknown): BillingPlanId {
  return BILLING_PLAN_IDS.has(raw as BillingPlanId)
    ? (raw as BillingPlanId)
    : DEFAULT_BILLING_PLAN_ID;
}

export function accountPlanFromMetadata(
  userMeta: Record<string, unknown>,
  email: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
  appMeta: Record<string, unknown> = {},
): AccountPlan {
  const devEmails = new Set(
    (env.WALKTHROUGH_DEVELOPER_EMAILS ?? "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  );
  if (email && devEmails.has(email.toLowerCase())) return "developer";
  return parseAccountPlan(
    appMeta.account_plan ??
      appMeta.accountPlan ??
      userMeta.account_plan ??
      userMeta.accountPlan,
  );
}

export function billingPlanIdFromMetadata(
  userMeta: Record<string, unknown>,
  email: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
  appMeta: Record<string, unknown> = {},
): BillingPlanId {
  const accountPlan = accountPlanFromMetadata(userMeta, email, env, appMeta);
  if (accountPlan === "developer") return "developer";
  const explicit = parseBillingPlanId(
    appMeta.billing_plan_id ??
      appMeta.billingPlanId ??
      userMeta.billing_plan_id ??
      userMeta.billingPlanId,
  );
  if (explicit !== "free") return explicit;
  if (accountPlan === "pro") return "pro_50";
  if (accountPlan === "enterprise") return "enterprise";
  return "free";
}

export function canUseCloudTranscription(plan: AccountPlan): boolean {
  return (
    plan === "free" ||
    plan === "pro" ||
    plan === "enterprise" ||
    plan === "developer"
  );
}

export type ProCloudTier = {
  id: Extract<BillingPlanId, "pro_50" | "pro_75" | "pro_100" | "pro_150">;
  name: string;
  priceLabel: string;
  monthlyPriceCents: number;
  cloudHours: number;
  maxTranscriptionHours: number;
};

export const PRO_CLOUD_TIERS: ProCloudTier[] = [
  {
    id: "pro_50",
    name: "Pro 50",
    priceLabel: "$9.99/month",
    monthlyPriceCents: 999,
    cloudHours: 50,
    maxTranscriptionHours: 2,
  },
  {
    id: "pro_75",
    name: "Pro 75",
    priceLabel: "$14.99/month",
    monthlyPriceCents: 1499,
    cloudHours: 75,
    maxTranscriptionHours: 2.5,
  },
  {
    id: "pro_100",
    name: "Pro 100",
    priceLabel: "$19.99/month",
    monthlyPriceCents: 1999,
    cloudHours: 100,
    maxTranscriptionHours: 3,
  },
  {
    id: "pro_150",
    name: "Pro 150",
    priceLabel: "$24.99/month",
    monthlyPriceCents: 2499,
    cloudHours: 150,
    maxTranscriptionHours: 3,
  },
];

export function proCloudTierFor(id: BillingPlanId): ProCloudTier {
  return PRO_CLOUD_TIERS.find((tier) => tier.id === id) ?? PRO_CLOUD_TIERS[0];
}

export const PLAN_CONFIGS: Record<AccountPlan, PlanConfig> = {
  free: {
    id: "free",
    name: "Free",
    priceLabel: "$0",
    audience: "",
    activeWalkthroughLimit: 2,
    templateLimit: 1,
    cloudTranscriptionMinutes: 60,
    storageGb: 2,
    dynamicAiUsageBilling: false,
    features: [
      "Create walkthroughs",
      "Upload floor plans and images",
      "Default node placement",
      "Photos, videos, notes, and audio recording",
      "60 cloud transcription minutes/month",
      "Basic playback",
      "Limited rich text",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceLabel: "$9.99-$24.99/month",
    audience: "",
    activeWalkthroughLimit: null,
    templateLimit: null,
    cloudTranscriptionMinutes: 3000,
    storageGb: 100,
    dynamicAiUsageBilling: false,
    features: [
      "Unlimited walkthroughs",
      "Templates and custom node styles",
      "Cloud transcription",
      "Raw and cleaned transcripts",
      "Summary, talking points, action items, and next steps",
      "Advanced playback and timeline",
      "Exports",
      "Full rich text notes",
      "Offline sync support",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    priceLabel: "$20/user/month",
    audience: "Minimum 3 users",
    minimumSeats: 3,
    activeWalkthroughLimit: null,
    templateLimit: null,
    cloudTranscriptionMinutes: null,
    storageGb: null,
    dynamicAiUsageBilling: true,
    features: [
      "Everything in Pro",
      "Team workspace",
      "Multi-user collaboration",
      "Roles and permissions",
      "Centralized project management",
      "Audit logs",
      "Custom branding",
      "Priority support",
      "Dynamic AI usage billed by contract",
      "Future CRM and project management integrations",
    ],
  },
  developer: {
    id: "developer",
    name: "Developer",
    priceLabel: "Internal testing",
    audience: "Test accounts",
    activeWalkthroughLimit: null,
    templateLimit: null,
    cloudTranscriptionMinutes: null,
    storageGb: null,
    dynamicAiUsageBilling: false,
    features: [
      "All Pro and Enterprise gates unlocked for testing",
      "No Stripe subscription required",
    ],
  },
};

export function planConfigFor(plan: AccountPlan): PlanConfig {
  return PLAN_CONFIGS[plan];
}

export function cloudTranscriptionLimitSeconds(plan: AccountPlan): number | null {
  return cloudTranscriptionLimitSecondsForBillingPlan(
    plan === "pro" ? "pro_50" : plan,
  );
}

export function cloudTranscriptionLimitSecondsForBillingPlan(
  billingPlanId: BillingPlanId,
): number | null {
  if (billingPlanId === "developer") return null;
  if (billingPlanId === "enterprise") return null;
  if (billingPlanId.startsWith("pro_")) {
    return proCloudTierFor(billingPlanId).cloudHours * 60 * 60;
  }
  if (billingPlanId === "free") return 60 * 60;
  return 0;
}

export function maxCloudTranscriptionSecondsForBillingPlan(
  billingPlanId: BillingPlanId,
): number | null {
  if (billingPlanId === "developer") return null;
  if (billingPlanId === "enterprise") return null;
  if (billingPlanId.startsWith("pro_")) {
    return proCloudTierFor(billingPlanId).maxTranscriptionHours * 60 * 60;
  }
  if (billingPlanId === "free") return 30 * 60;
  return 0;
}

export function includedCloudTranscriptionCountForBillingPlan(
  billingPlanId: BillingPlanId,
): number | null {
  if (billingPlanId === "free") return null;
  return null;
}

export function usesDynamicAiUsageBilling(plan: AccountPlan): boolean {
  return plan === "enterprise";
}

export function labelForBillingPlan(id: BillingPlanId): string {
  if (id === "developer") return "Developer";
  if (id === "enterprise") return "Enterprise";
  if (id.startsWith("pro_")) return proCloudTierFor(id).name;
  return "Free";
}

export function legacyCloudTranscriptionLimitSeconds(plan: AccountPlan): number | null {
  const minutes = PLAN_CONFIGS[plan].cloudTranscriptionMinutes;
  return minutes === null ? null : minutes * 60;
}

export function labelForAccountPlan(plan: AccountPlan): string {
  if (plan === "developer") return "Developer";
  if (plan === "enterprise") return "Enterprise";
  if (plan === "pro") return "Pro";
  return "Free";
}
