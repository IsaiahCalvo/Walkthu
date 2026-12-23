import type { WalkthroughInvite, WalkthroughOwner } from "@/lib/walkthrough-invites";

/** How the people in Document access are ordered (Survey's ACCESS_SORTS). */
export type AccessSort = "role" | "name";
export const ACCESS_SORTS: readonly { value: AccessSort; label: string }[] = [
  { value: "role", label: "Role" },
  { value: "name", label: "Name" },
];

const ROLE_RANK: Record<WalkthroughInvite["role"], number> = { editor: 0, viewer: 1 };

/** The people who joined, in the picked order. The owner's row is drawn first. */
export function sortMembers(invites: readonly WalkthroughInvite[], sort: AccessSort): WalkthroughInvite[] {
  const byName = (a: WalkthroughInvite, b: WalkthroughInvite) => a.email.localeCompare(b.email);
  return invites
    .filter((invite) => invite.state === "joined")
    .sort((a, b) => (sort === "role" ? ROLE_RANK[a.role] - ROLE_RANK[b.role] : 0) || byName(a, b));
}

/** Invites nobody has opened yet, or that ended unopened. */
export function waitingInvites(invites: readonly WalkthroughInvite[]): WalkthroughInvite[] {
  return invites.filter((invite) => invite.state !== "joined");
}

export function ownerWords(owner: WalkthroughOwner): { primary: string; secondary: string } {
  const primary = owner.name || owner.email || "Owner";
  return { primary, secondary: owner.name && owner.email ? owner.email : "" };
}

/** "1 member · 0 pending · 2 share links", the words at the dialog's foot. */
export function accessCountWords(members: number, pending: number, links: number): string {
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return `${count(members, "member")} · ${pending} pending · ${count(links, "share link")}`;
}
