import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { WalkthroughLock } from "@/lib/walkthrough-lock-copy";
import type { WalkthroughStats } from "../home-stats";

export type Walkthrough = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  /** False when the signed-in person may not delete it. */
  can_delete?: boolean;
  /** False when the signed-in person may only look at it. */
  can_edit?: boolean;
  owner_id?: string;
  /** Home's list columns, as Survey's (KAL-907). Left out when unknown. */
  created_at?: string;
  project?: { id: string; name: string } | null;
  /** Every project it is in, when more than one (`project` is the first). */
  project_ids?: string[];
  size_bytes?: number | null;
  /** One of this person's own that someone else can open (an invite, a
   * live share or guest link, a project with other members): Home's
   * Shared by me (KAL-907). Left out when it isn't, or can't be read. */
  shared_by_me?: boolean;
  /** This person's own labels on it, a to z (KAL-907 round 4, Survey's
   * document_tags). Left out when it has none or they can't be read. */
  labels?: string[];
  /** When this person last opened it (Survey's document_opens). */
  opened_at?: string;
  /** Read-only for everyone until its owner unlocks it (KAL-1001). null: open
   * for editing. Left out: the database can't lock yet, so no Lock row. */
  lock?: WalkthroughLock | null;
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

export type HomeSection = "home" | "projects" | "templates" | "library" | "settings" | "archive";
