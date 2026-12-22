import type { createClient } from "@/utils/supabase/server";
import { readHomeWalkthroughRows, type HomeWalkthroughRows } from "./home-walkthrough-rows";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Who may delete a walkthrough. The same rule as the database's
 * private.user_can_manage_walkthrough (KAL-187): the company, not the person
 * who made it, owns a company walkthrough. So only its owner or an admin may
 * delete it; a personal walkthrough is deleted by its owner alone. Members,
 * guests and people it was shared with can't delete it.
 */
export function walkthroughCanDelete(
  walkthrough: { owner_id: string; organization_id: string | null },
  userId: string,
  managedOrganizationIds: ReadonlySet<string>,
): boolean {
  if (walkthrough.organization_id === null) {
    return walkthrough.owner_id === userId;
  }
  return managedOrganizationIds.has(walkthrough.organization_id);
}

/**
 * Which of these walkthroughs the signed-in person may delete, so Home can
 * show Delete as unavailable instead of failing after the confirm box.
 * Answers null when it can't tell; the server action still decides.
 */
export async function loadWalkthroughDeletePermissions(
  supabase: SupabaseServerClient,
  rows: ReadonlyArray<{ id: string; owner_id: string }>,
  walkthroughRows: Promise<HomeWalkthroughRows> = readHomeWalkthroughRows(
    supabase,
    rows.map((row) => row.id),
  ),
): Promise<Map<string, boolean> | null> {
  if (rows.length === 0) return new Map();
  try {
    const claims = await supabase.auth.getClaims();
    const userId = claims.data?.claims?.sub;
    if (claims.error || typeof userId !== "string" || !userId) return null;

    const [walkthroughs, memberships] = await Promise.all([
      walkthroughRows,
      supabase
        .from("organization_members")
        .select("organization_id,role")
        .eq("user_id", userId)
        .eq("status", "active"),
    ]);
    if (walkthroughs.error || memberships.error) return null;

    const managed = new Set<string>();
    for (const raw of (memberships.data ?? []) as Array<{
      organization_id?: unknown;
      role?: unknown;
    }>) {
      if (
        typeof raw.organization_id === "string" &&
        (raw.role === "owner" || raw.role === "admin")
      ) {
        managed.add(raw.organization_id);
      }
    }

    const organizationById = new Map<string, string | null>();
    for (const raw of (walkthroughs.data ?? []) as Array<{
      id?: unknown;
      organization_id?: unknown;
    }>) {
      if (typeof raw.id !== "string") continue;
      organizationById.set(
        raw.id,
        typeof raw.organization_id === "string" ? raw.organization_id : null,
      );
    }

    const result = new Map<string, boolean>();
    for (const row of rows) {
      if (!organizationById.has(row.id)) continue;
      result.set(
        row.id,
        walkthroughCanDelete(
          {
            owner_id: row.owner_id,
            organization_id: organizationById.get(row.id) ?? null,
          },
          userId,
          managed,
        ),
      );
    }
    return result;
  } catch {
    return null;
  }
}
