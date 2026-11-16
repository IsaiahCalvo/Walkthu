import type { ShareLinkRecord } from "@/app/actions/share-actions";
import type { ExpiryPolicy } from "@/lib/share-links";

export type ShareModalSection = "invite" | "public-link" | "guest-edit";
export type ExpiryChoice = "7d" | "30d" | "never" | "custom";

export function buildExpiryPolicy(
  expiryChoice: ExpiryChoice,
  customExpiry: string,
): ExpiryPolicy | null {
  if (expiryChoice === "7d") return "7d";
  if (expiryChoice === "30d") return "30d";
  if (expiryChoice === "never") return "never";
  if (!customExpiry) return null;
  return { customExpiresAt: customExpiry };
}

export function moveShareLinkToRevoked({
  active,
  revoked,
  shareLinkId,
  revokedAt,
}: {
  active: ShareLinkRecord[];
  revoked: ShareLinkRecord[];
  shareLinkId: string;
  revokedAt: string;
}) {
  const found = active.find((link) => link.id === shareLinkId);
  return {
    active: active.filter((link) => link.id !== shareLinkId),
    revoked: found ? [{ ...found, revokedAt }, ...revoked] : revoked,
  };
}
