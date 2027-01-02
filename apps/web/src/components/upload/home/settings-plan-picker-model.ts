import { PLAN_CONFIGS, PRO_CLOUD_TIERS, type AccountPlan } from "@/lib/account-plan";

export type VisiblePlan = Extract<AccountPlan, "free" | "pro" | "enterprise">;

export type BillingCycle = "monthly" | "yearly";
/** Pro bought through the Kal Voe checkout: one price a month or a year, with
 * the trial. null where this server can't sell it that way. */
export type SuiteOffer = { cycle: BillingCycle; trialUsed?: boolean } | null;

// Walkthru Pro for a year, the price kalvoe.com sells (KAL-856): two months free.
const PRO_YEAR = { amount: "$120", was: "$144" };

export const PLAN_ORDER: readonly VisiblePlan[] = ["free", "pro", "enterprise"];

const gb = (plan: VisiblePlan) => `${PLAN_CONFIGS[plan].storageGb} GB`;

/** What a plan has, limits first: the numbers kalvoe.com's pricing page names and the server holds people to. */
const FEATURES: Record<VisiblePlan, readonly string[]> = {
  free: [
    `${PLAN_CONFIGS.free.activeWalkthroughLimit} documents at a time`,
    `${PLAN_CONFIGS.free.templateLimit} template`,
    `${gb("free")} of storage`,
    `${PLAN_CONFIGS.free.cloudTranscriptionMinutes} minutes of transcription a month`,
    "Photos, video, notes and audio",
    "Basic playback",
  ],
  pro: [
    "Unlimited documents",
    "Unlimited templates and node styles",
    `${gb("pro")} of storage`,
    `${PRO_CLOUD_TIERS[0]!.cloudHours} hours of transcription a month`,
    "Transcript, summary and next steps",
    "Full playback and exports",
  ],
  enterprise: [
    "Everything in Pro for every person",
    `${gb("enterprise")} of storage a person`,
    `${PLAN_CONFIGS.enterprise.cloudTranscriptionMinutes! / 60} hours of transcription a month each`,
    "Roles and permissions",
    "Audit logs",
    "Your branding, and priority support",
  ],
};
export const planFeatures = (plan: VisiblePlan): readonly string[] => FEATURES[plan];

/** The price as Survey's cards set it: the amount large, the rest small. */
export function planPrice(plan: VisiblePlan, offer: SuiteOffer = null): { amount: string; per: string; note: string } {
  if (plan === "pro" && offer?.cycle === "yearly") return { amount: PRO_YEAR.amount, per: "a year", note: `Instead of ${PRO_YEAR.was}` };
  const amount = PLAN_CONFIGS[plan].priceLabel.split("/")[0]!;
  return { amount, per: { free: "", pro: "a month", enterprise: "a person, a month" }[plan], note: PLAN_CONFIGS[plan].audience };
}
