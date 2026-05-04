import type Stripe from "stripe";
import type { OrganizationBillingStatus } from "@/lib/organizations";

export const ENTERPRISE_MINIMUM_SEATS = 3;

export function buildEnterpriseCheckoutMetadata(input: {
  userId: string;
  organizationId: string;
  minimumSeats?: number;
}): Record<string, string> {
  return {
    supabase_user_id: input.userId,
    organization_id: input.organizationId,
    account_plan: "enterprise",
    billing_plan_id: "enterprise",
    minimum_seats: String(input.minimumSeats ?? ENTERPRISE_MINIMUM_SEATS),
    cloud_transcription_minutes: "unlimited",
    max_transcription_minutes: "unlimited",
  };
}

export function stripeStatusToOrganizationBillingStatus(
  status: Stripe.Subscription.Status | string,
): OrganizationBillingStatus {
  if (status === "active" || status === "trialing") return "active";
  if (status === "past_due") return "past_due";
  return "cancelled";
}

export function enterpriseSeatQuantityFromSubscription(
  subscription: { items: { data: Array<{ quantity?: number | null }> } },
): number {
  const seatQuantity = subscription.items.data.reduce((max, item) => {
    return Math.max(max, item.quantity ?? 0);
  }, 0);
  return Math.max(ENTERPRISE_MINIMUM_SEATS, seatQuantity);
}
