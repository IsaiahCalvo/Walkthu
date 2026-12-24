import {
  GUEST_LINK_EXPIRY_CHOICES,
  type GuestEditLinkRecord,
  type GuestLinkExpiry,
} from "@/lib/guest-links";
import type { ShareLinkRecord } from "@/app/actions/share-actions";
import type { ExpiryPolicy } from "@/lib/share-links";

// Share's links, as Survey's guest links: one picker for what the guest may
// do and one for how long. Walkthru keeps the two kinds in two tables: a view
// link (share_links) and an edit link (walkthrough_guest_links).

export type LinkRole = "viewer" | "editor";

/** A view link lasts 30 days at most, so it offers no longer choice. */
const VIEW_EXPIRY_CHOICES = ["4 hours", "1 day", "1 week", "1 month"] as const satisfies readonly GuestLinkExpiry[];

export function linkExpiryChoices(role: LinkRole): readonly GuestLinkExpiry[] {
  return role === "editor" ? GUEST_LINK_EXPIRY_CHOICES : VIEW_EXPIRY_CHOICES;
}

/** The picked time, or the longest this kind allows. */
export function clampLinkExpiry(role: LinkRole, expiry: GuestLinkExpiry): GuestLinkExpiry {
  return linkExpiryChoices(role).includes(expiry) ? expiry : "1 month";
}

const HOUR_MS = 60 * 60 * 1000;

/** What a view link's time is to the server. */
export function viewLinkPolicy(expiry: GuestLinkExpiry, now = Date.now()): ExpiryPolicy {
  if (expiry === "4 hours") return { customExpiresAt: new Date(now + 4 * HOUR_MS).toISOString() };
  if (expiry === "1 day") return { customExpiresAt: new Date(now + 24 * HOUR_MS).toISOString() };
  return expiry === "1 week" ? "7d" : "30d";
}

/** One live link of either kind, as the list draws it. */
export type LiveLink = { id: string; role: LinkRole; createdAt: string; expiresAt: string | null; who: string; hasPassword?: boolean };

export function viewLinkRow(link: ShareLinkRecord): LiveLink {
  return {
    id: link.id,
    role: "viewer",
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    hasPassword: link.hasPassword,
    who: link.viewCount ? `${link.viewCount} view${link.viewCount === 1 ? "" : "s"}` : "Nobody yet",
  };
}

export function editLinkRow(link: GuestEditLinkRecord): LiveLink {
  return {
    id: link.id,
    role: "editor",
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    hasPassword: link.hasPassword,
    who: link.guests.length ? link.guests.join(", ") : "Nobody yet",
  };
}

/** "Ends in 3 days", "Ends Jan 4": Survey's guestLinkEnds. */
export function linkEnds(expiresAt: string | null, now = Date.now()): string {
  if (!expiresAt) return "No end";
  const ms = Date.parse(expiresAt) - now;
  if (!(ms > 0)) return "Ended";
  const hours = Math.round(ms / HOUR_MS);
  if (hours < 1) return "Ends within the hour";
  if (hours < 24) return `Ends in ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.round(ms / (24 * HOUR_MS));
  if (days <= 1) return "Ends tomorrow";
  if (days < 7) return `Ends in ${days} days`;
  return `Ends ${new Date(expiresAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: days > 300 ? "numeric" : undefined })}`;
}
