import { createGuestEditLinkAction } from "@/app/actions/guest-link-actions";
import { createShareLinkAction } from "@/app/actions/share-actions";
import { guestLinkUrl, type GuestLinkExpiry } from "@/lib/guest-links";
import { orUnreachable } from "@/lib/server-reach";
import { editLinkRow, viewLinkPolicy, viewLinkRow, type LinkRole, type LiveLink } from "./share-link-kinds";

/** Makes a link for one role and copies it. Its address shows only now. */
export async function makeShareLink(input: {
  walkthroughId: string;
  role: LinkRole;
  expiresIn: GuestLinkExpiry;
  /** Optional: asked before the walk opens. */
  password?: string | null;
}): Promise<{ ok: true; link: LiveLink; url: string; copied: boolean } | { ok: false; reason: string }> {
  const { walkthroughId, role, expiresIn } = input;
  const lock = input.password ? { password: input.password } : {};
  if (role === "editor") {
    const made = await orUnreachable(createGuestEditLinkAction({ walkthroughId, expiresIn, ...lock }));
    if (!made.ok) return made;
    const url = guestLinkUrl(window.location.origin, made.token);
    return { ok: true, link: editLinkRow(made.link), url, copied: await copyText(url) };
  }
  const made = await orUnreachable(createShareLinkAction({ walkthroughId, expiryPolicy: viewLinkPolicy(expiresIn), ...lock }));
  if (!made.ok) return made;
  const url = made.link.url ?? "";
  return { ok: true, link: viewLinkRow(made.link), url, copied: await copyText(url) };
}

export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
