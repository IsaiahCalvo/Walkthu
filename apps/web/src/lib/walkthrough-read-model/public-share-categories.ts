import { readCuePages } from "@/lib/transcript-cue-pages";
import type { createSupabaseAdminClient } from "@/lib/supabase-admin";
import type { PublicShareRows } from "./public-share-assembler";
import type { NodeTypeRecord } from "./types";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** What a view-only reader gets of a Category: its look, no owner or library. */
export type PublicShareCategoryRow = Omit<
  NodeTypeRecord,
  "template_id" | "walkthrough_id" | "iconSignedUrl" | "iconSignedUrlExpiresAt"
>;

const CATEGORY_COLUMNS =
  "id,name,color,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale,sort_order";

type PlaceRow = {
  id: string;
  building: string | null;
  wing: string | null;
  floor_label: string | null;
  location: string | null;
};

/**
 * Adds each Node's place and the Categories the walk's Nodes use to a view
 * link's or a Project walk's rows (KAL-1005): the database function that hands
 * out the walk returns neither, so every Node showed as "Unknown category".
 * Call it only with rows that function returned; it decided who may see them.
 * Best effort: without these the walk still opens.
 */
export async function withCategoriesAndPlaces(
  admin: AdminClient,
  rows: PublicShareRows,
): Promise<PublicShareRows> {
  const nodes = rows.nodes ?? [];
  if (nodes.length === 0) return rows;
  const [places, categories] = await Promise.all([
    readPlaces(admin, rows.walkthrough.id),
    readCategories(admin, nodes.map((node) => node.node_type_id)),
  ]);
  return {
    ...rows,
    nodes: nodes.map((node) => {
      const place = places.get(node.id);
      return place
        ? {
            ...node,
            building: place.building,
            wing: place.wing,
            floor_label: place.floor_label,
            location: place.location,
          }
        : node;
    }),
    categories,
  };
}

async function readPlaces(admin: AdminClient, walkthroughId: string): Promise<ReadonlyMap<string, PlaceRow>> {
  try {
    const { data, error } = await readCuePages<PlaceRow>((start, end) =>
      admin
        .from("nodes")
        .select("id,building,wing,floor_label,location")
        .eq("walkthrough_id", walkthroughId)
        .is("deleted_at", null)
        .order("id")
        .range(start, end),
    );
    if (error) throw error;
    return new Map((data ?? []).map((row) => [row.id, row]));
  } catch (error) {
    warn("places", error);
    return new Map();
  }
}

export async function readCategories(
  admin: AdminClient,
  ids: readonly (string | null | undefined)[],
): Promise<PublicShareCategoryRow[]> {
  const used = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (used.length === 0) return [];
  try {
    const { data, error } = await admin
      .from("node_types")
      .select(CATEGORY_COLUMNS)
      .in("id", used)
      .is("deleted_at", null)
      .order("sort_order")
      .order("id");
    if (error) throw error;
    return (data ?? []) as unknown as PublicShareCategoryRow[];
  } catch (error) {
    warn("categories", error);
    return [];
  }
}

function warn(what: string, error: unknown) {
  console.warn(`[share] could not load ${what}`, (error as { message?: string } | null)?.message ?? error);
}

/** Lets a view link serve the icon of a Category its own Nodes use, and no other. */
export async function publicShareCategoryIcon(
  admin: AdminClient,
  rows: PublicShareRows,
  storagePath: string,
): Promise<boolean> {
  const categories = await readCategories(admin, (rows.nodes ?? []).map((node) => node.node_type_id));
  return categories.some((category) => category.icon_storage_path === storagePath);
}
