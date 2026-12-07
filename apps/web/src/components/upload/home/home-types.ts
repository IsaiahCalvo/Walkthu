import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { WalkthroughStats } from "../home-stats";

export type Walkthrough = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  /** False when the signed-in person may not delete it. */
  can_delete?: boolean;
  owner_id?: string;
  thumbnail?: {
    format: string;
    signedUrl: string | null;
    originalFilename: string | null;
    width: number | null;
    height: number | null;
    rotation?: 90 | 180 | 270;
  };
  stats?: WalkthroughStats;
};

export type SettingsUser = {
  id: string;
  email: string | null;
  verifiedDeletionEmail: string | null;
  displayName: string | null;
  preferences: UserPreferences;
  accountPlan: AccountPlan;
  billingPlanId: BillingPlanId;
};

export type HomeSection = "home" | "projects" | "templates" | "settings" | "archive";
