import { accountDisplayName } from "@/vendor/survey-home/accountName.js";
import { userColorFill } from "@/vendor/survey-home/userColors.js";

type Account = { id?: string | null; displayName: string | null; email: string | null };

/** The account's name, by Survey's own rule (vendor/survey-home/accountName.js,
 *  KAL-907 round 5): the display name, or the part of the email before the @. */
export function accountName(user: Pick<Account, "displayName" | "email">): string {
  return accountDisplayName({ email: user.email ?? "", name: user.displayName ?? "" }, "Account");
}

/** Your picture: one or two letters on your own colour, the same on Home and
 *  in a document's tab strip (KAL-976), and in Survey and Plot. */
export function accountFace(user: Account): { initials: string; fill: string; ink: string } {
  const name = accountName(user);
  return { initials: initialsOf(name), fill: userColorFill(user.id || name), ink: "#1c1f26" };
}

/** No account: the same picture and menu, for "Guest", as in Survey and Plot. */
export const GUEST: Account = { id: null, displayName: "Guest", email: null };

function initialsOf(name: string) {
  const parts = name.split("@")[0].split(/[\s._-]+/).map((part) => part.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  if (parts.length < 2) return (parts[0]?.slice(0, 2) || "?").toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
