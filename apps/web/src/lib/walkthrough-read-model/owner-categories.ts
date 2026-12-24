import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { readCuePages } from "@/lib/transcript-cue-pages";
import type { createClient } from "@/utils/supabase/server";
import { readCategories } from "./public-share-categories";
import { createStorageUrlSigner, type SignedStorageUrl } from "./storage-urls";
import type { NodeTypeRecord } from "./types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
type UsesCategory = { node_type_id: string | null };

/**
 * The owner's own Categories that this walk's Nodes use, for someone who
 * edits the walk but isn't its owner (a guest edit link, an Editor invite).
 * The database lets them read only the walk's own Categories, so these Nodes
 * showed as "Unknown category". `nodes` must be rows the reader could read;
 * the rest of the owner's library stays out of the answer, and so do its ids.
 * Best effort: without these the walk still opens.
 */
export async function loadOwnerCategoriesInUse({
  walkthroughId,
  nodes,
  nodeTypes,
}: {
  walkthroughId: string;
  nodes: readonly UsesCategory[];
  nodeTypes: readonly Pick<NodeTypeRecord, "id">[];
}): Promise<NodeTypeRecord[]> {
  const readable = new Set(nodeTypes.map((type) => type.id));
  const missing = nodes.map((node) => node.node_type_id).filter((id) => id && !readable.has(id));
  if (missing.length === 0) return [];
  try {
    const admin = createSupabaseAdminClient();
    const categories = (await readCategories(admin, missing)).map((category) => ({
      ...category,
      template_id: null,
      // Offered in this walk, as the walk's own Categories are.
      walkthrough_id: walkthroughId,
    })) as NodeTypeRecord[];
    await createStorageUrlSigner(admin).attachNodeTypeIconUrls(categories);
    return categories;
  } catch (error) {
    console.warn("[categories] could not load the owner's", (error as { message?: string } | null)?.message ?? error);
    return [];
  }
}

/** Of `storagePaths`, the icons of the owner's Categories this walk's Nodes use, signed. */
export async function signOwnerCategoryIcons({
  supabase,
  walkthroughId,
  storagePaths,
}: {
  /** The reader's own client: it decides which Nodes count. */
  supabase: SupabaseServerClient;
  walkthroughId: string;
  storagePaths: readonly string[];
}): Promise<Map<string, SignedStorageUrl>> {
  if (storagePaths.length === 0) return new Map();
  try {
    const { data: nodes } = await readCuePages<UsesCategory>((start, end) =>
      supabase
        .from("nodes")
        .select("node_type_id")
        .eq("walkthrough_id", walkthroughId)
        .is("deleted_at", null)
        .not("node_type_id", "is", null)
        .order("id")
        .range(start, end),
    );
    if (!nodes?.length) return new Map();
    const admin = createSupabaseAdminClient();
    const icons = new Set((await readCategories(admin, nodes.map((node) => node.node_type_id))).map((type) => type.icon_storage_path));
    return await createStorageUrlSigner(admin).signedMediaUrlsWithExpiry(storagePaths.filter((path) => icons.has(path)));
  } catch {
    return new Map();
  }
}

/** True for a Category from the library of the walk's owner or Company. */
export async function isWalkOwnersCategory(walkthroughId: string, categoryId: string): Promise<boolean> {
  try {
    const admin = createSupabaseAdminClient();
    const [walk, category] = await Promise.all([
      admin.from("walkthroughs").select("owner_id,organization_id").eq("id", walkthroughId).maybeSingle(),
      admin
        .from("node_types")
        .select("owner_id,organization_id,walkthrough_id")
        .eq("id", categoryId)
        .is("deleted_at", null)
        .maybeSingle(),
    ]);
    if (!walk.data || !category.data || category.data.walkthrough_id !== null) return false;
    return (
      category.data.owner_id === walk.data.owner_id ||
      (category.data.organization_id !== null && category.data.organization_id === walk.data.organization_id)
    );
  } catch {
    return false;
  }
}
