import { supabase } from "@/lib/supabase";

export const documentViews = {
  all: "All files",
  sent: "Shared by me",
  received: "Shared with me",
};
export type DocumentView = keyof typeof documentViews;

export const listSizes = {
  large: "Large list",
  medium: "Medium list",
  compact: "Compact list",
  tiles: "Tiles",
};
export type ListSize = keyof typeof listSizes;

// Only fetch IDs, never invitation addresses or guest link tokens. A document
// can have many active links. Page through them before reporting a count.
export async function sharedDocumentIds(userId: string) {
  const ids = new Set<string>();
  const now = new Date().toISOString();
  await Promise.all((["walkthrough_shares", "share_links", "walkthrough_guest_links"] as const).map(async table => {
    // Only an unclaimed invitation expires. A joined collaborator retains
    // access until revoked. Guest edit links always have an expiry.
    const active = table === "walkthrough_shares" ? `invitee_user_id.not.is.null,expires_at.gt.${now}`
      : table === "walkthrough_guest_links" ? `expires_at.gt.${now}`
      : `expires_at.is.null,expires_at.gt.${now}`;
    const limit = 200;
    for (let offset = 0; ; offset += limit) {
      const { data, error } = await supabase.from(table)
        .select("walkthrough_id").eq(table === "walkthrough_guest_links" ? "created_by" : "owner_id", userId).is("revoked_at", null)
        .or(active).order("id").range(offset, offset + limit - 1);
      if (error || !Array.isArray(data)) throw new Error("Sharing details unavailable");
      for (const row of data) ids.add(row.walkthrough_id);
      if (data.length < limit) return;
    }
  }));
  return ids;
}
