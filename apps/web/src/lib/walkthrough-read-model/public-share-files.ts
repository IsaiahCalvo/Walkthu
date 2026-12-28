import { hashShareToken } from "@/lib/share-links-server";
import type { createSupabaseAdminClient } from "@/lib/supabase-admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type PublicShareFile =
  | { of: "plan"; format: string | null; filename: string | null }
  | { of: "media"; kind: string }
  | { of: "category" };

type LinkRow = {
  revoked_at: string | null;
  expires_at: string | null;
  walkthrough_id: string;
  walkthroughs: { deleted_at: string | null; page_order: unknown } | null;
};
type Spot = { floor_id: string | null; page_index: number | null };

/**
 * What a view link's file is, or null when the link does not hand it out.
 *
 * `get_public_share_walkthrough` answers the same question, but it counts a
 * view and reads the whole walk each time, and the page asks for many parts of
 * a PDF: one open was counted as four views (KAL-1017). This keeps that
 * function's rules: no deleted walk, plan or file, and nothing of a Node on a
 * deleted page.
 */
export async function findPublicShareFile(
  admin: AdminClient,
  token: string,
  storagePath: string,
  now = Date.now(),
): Promise<PublicShareFile | null> {
  const found = await admin
    .from("share_links")
    .select("walkthrough_id,revoked_at,expires_at,walkthroughs(deleted_at,page_order)")
    .eq("token_hash", hashShareToken(token))
    .maybeSingle();
  if (found.error) throw found.error;
  const link = found.data as unknown as LinkRow | null;
  if (
    !link?.walkthroughs || link.walkthroughs.deleted_at || link.revoked_at ||
    !link.expires_at || Date.parse(link.expires_at) <= now
  ) return null;
  const walkthroughId = link.walkthrough_id;
  const onDeletedPage = deletedPages(link.walkthroughs.page_order);

  const [plans, media] = await Promise.all([
    admin
      .from("floor_assets")
      .select("format,original_filename,floors!floor_assets_floor_id_fkey!inner(id)")
      .eq("walkthrough_id", walkthroughId)
      .eq("storage_path", storagePath)
      .is("deleted_at", null)
      .is("floors.deleted_at", null)
      .limit(1),
    admin
      .from("media_assets")
      .select("kind,nodes(floor_id,page_index)")
      .eq("walkthrough_id", walkthroughId)
      .eq("storage_path", storagePath)
      .is("deleted_at", null),
  ]);
  if (plans.error) throw plans.error;
  if (media.error) throw media.error;

  const plan = plans.data[0];
  if (plan) return { of: "plan", format: plan.format, filename: plan.original_filename };
  const shown = (media.data as unknown as Array<{ kind: string; nodes: Spot | null }>)
    .find(({ nodes: node }) => !node || !onDeletedPage(node));
  if (shown) return { of: "media", kind: shown.kind };

  // The icon of a Category this walk's own Nodes use, and no other.
  const icons = await admin
    .from("node_types")
    .select("id")
    .eq("icon_storage_path", storagePath)
    .is("deleted_at", null)
    .limit(50);
  if (icons.error) throw icons.error;
  if (icons.data.length === 0) return null;
  const users = await admin
    .from("nodes")
    .select("floor_id,page_index")
    .eq("walkthrough_id", walkthroughId)
    .in("node_type_id", icons.data.map(({ id }) => id))
    .is("deleted_at", null);
  if (users.error) throw users.error;
  return (users.data as Spot[]).some((node) => !onDeletedPage(node)) ? { of: "category" } : null;
}

/** A page deleted in Pages stays in the walk's order, marked hidden, so Undo can bring it back. */
function deletedPages(pageOrder: unknown): (spot: Spot) => boolean {
  const hidden = new Set<string>();
  for (const page of Array.isArray(pageOrder) ? pageOrder : []) {
    if (page?.hidden === true) hidden.add(`${page.floorId}:${page.pageIndex}`);
  }
  return ({ floor_id, page_index }) => hidden.has(`${floor_id}:${page_index ?? 0}`);
}
