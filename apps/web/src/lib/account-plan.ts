export type AccountPlan = "free" | "pro" | "enterprise" | "developer";
export type BillingPlanId =
  | "free"
  | "pro_50"
  | "pro_75"
  | "pro_100"
  | "pro_150"
  | "pro_suite"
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
  "pro_suite",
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
      appMeta.accountPlan,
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
      appMeta.billingPlanId,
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

/** The first one is Walkthru Pro, the only one sold (KAL-856, KAL-1047): the
 * same plan and price as kalvoe.com. Its id keeps the old name because saved
 * accounts and the checkout use it. The others are no longer sold; they stay
 * so an account that has one keeps what it paid for. */
export const PRO_CLOUD_TIERS: ProCloudTier[] = [
  {
    id: "pro_50",
    name: "Pro",
    priceLabel: "$12/month",
    monthlyPriceCents: 1200,
    cloudHours: 20,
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
      "Create documents",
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
    priceLabel: "$12/month",
    audience: "",
    activeWalkthroughLimit: null,
    templateLimit: null,
    cloudTranscriptionMinutes: 20 * 60,
    storageGb: 50,
    dynamicAiUsageBilling: false,
    features: [
      "Unlimited documents",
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
    priceLabel: "$30/person/month",
    audience: "Or $25 a month, paid yearly. At least 3 people.",
    minimumSeats: 3,
    activeWalkthroughLimit: null,
    templateLimit: null,
    // For each person, as kalvoe.com says (KAL-1047).
    cloudTranscriptionMinutes: 20 * 60,
    storageGb: 100,
    dynamicAiUsageBilling: false,
    features: [
      "Everything in Pro",
      "Team workspace",
      "Multi-user collaboration",
      "Roles and permissions",
      "Centralized project management",
      "Audit logs",
      "Custom branding",
      "Priority support",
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

/** What kalvoe.com promises with the Kal Voe Suite, over Walkthru Pro's own. */
const SUITE_STORAGE_GB = 100;

/** How much a person can store, or null for no limit. The Suite is Pro here,
 * with more storage. */
export function storageGbFor(
  plan: AccountPlan,
  billingPlanId?: BillingPlanId,
): number | null {
  if (plan === "pro" && billingPlanId === "pro_suite") return SUITE_STORAGE_GB;
  return PLAN_CONFIGS[plan].storageGb;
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
  if (billingPlanId === "enterprise") {
    return PLAN_CONFIGS.enterprise.cloudTranscriptionMinutes! * 60;
  }
  if (billingPlanId.startsWith("pro_")) {
    return proCloudTierFor(billingPlanId).cloudHours * 60 * 60;
  }
  if (billingPlanId === "free") return 60 * 60;
  return 0;
}

/** One recording, the longest any plan has allowed. */
const ENTERPRISE_MAX_TRANSCRIPTION_SECONDS = 3 * 60 * 60;

export function maxCloudTranscriptionSecondsForBillingPlan(
  billingPlanId: BillingPlanId,
): number | null {
  if (billingPlanId === "developer") return null;
  if (billingPlanId === "enterprise") return ENTERPRISE_MAX_TRANSCRIPTION_SECONDS;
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
  return PLAN_CONFIGS[plan].dynamicAiUsageBilling;
}

export function labelForBillingPlan(id: BillingPlanId): string {
  if (id === "developer") return "Developer";
  if (id === "enterprise") return "Enterprise";
  if (id === "pro_suite") return "Kal Voe Suite";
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
