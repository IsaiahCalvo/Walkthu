import type { WalkthroughInvite, WalkthroughOwner } from "@/lib/walkthrough-invites";

/** How the people in Document access are ordered (Survey's ACCESS_SORTS). */
export type AccessSort = "role" | "name" | "activity";
export const ACCESS_SORTS: readonly { value: AccessSort; label: string }[] = [
  { value: "role", label: "Role" },
  { value: "name", label: "Name" },
  { value: "activity", label: "Activity" },
];

const ROLE_RANK: Record<WalkthroughInvite["role"], number> = { editor: 0, viewer: 1 };

/** Newest first; someone with no time comes last. */
const openedMs = (invite: WalkthroughInvite) => Date.parse(invite.lastOpenedAt ?? "") || 0;

/** The people who joined, in the picked order. The owner's row is drawn first. */
export function sortMembers(invites: readonly WalkthroughInvite[], sort: AccessSort): WalkthroughInvite[] {
  const byName = (a: WalkthroughInvite, b: WalkthroughInvite) => (a.name || a.email).localeCompare(b.name || b.email);
  return invites
    .filter((invite) => invite.state === "joined")
    .sort((a, b) => {
      if (sort === "role") return ROLE_RANK[a.role] - ROLE_RANK[b.role] || byName(a, b);
      if (sort === "activity") return openedMs(b) - openedMs(a) || byName(a, b);
      return byName(a, b);
    });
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
export function accessCountWords(members: number, pending: number, links: number | null): string {
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  // Links that did not load are left out: "0 share links" would be a claim.
  return `${count(members, "member")} · ${pending} pending${links === null ? "" : ` · ${count(links, "share link")}`}`;
}
