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

/** What the signed-in person may do with one walkthrough on Home. */
export type WalkthroughPermissions = {
  canDelete: boolean;
  /** Left out when it can't tell. */
  canEdit?: boolean;
};

/**
 * What the signed-in person may do with these walkthroughs, so Home can show
 * Delete, Rename, Duplicate and Move as unavailable instead of failing after
 * the person has typed or picked. Answers null when it can't tell; the server
 * actions still decide.
 *
 * Editing follows the database's walkthru_private.user_can_write_walkthrough:
 * your own, your company's, one you hold an editor invite to, or one opened
 * from a guest edit link.
 */
export async function loadWalkthroughPermissions(
  supabase: SupabaseServerClient,
  rows: ReadonlyArray<{ id: string; owner_id: string }>,
  walkthroughRows: Promise<HomeWalkthroughRows> = readHomeWalkthroughRows(
    supabase,
    rows.map((row) => row.id),
  ),
): Promise<Map<string, WalkthroughPermissions> | null> {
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
    const memberOf = new Set<string>();
    for (const raw of (memberships.data ?? []) as Array<{
      organization_id?: unknown;
      role?: unknown;
    }>) {
      if (typeof raw.organization_id !== "string") continue;
      memberOf.add(raw.organization_id);
      if (raw.role === "owner" || raw.role === "admin") managed.add(raw.organization_id);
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

    const known = rows.filter((row) => organizationById.has(row.id));
    const companyOf = (id: string) => organizationById.get(id) ?? null;
    const ownRight = (row: { id: string; owner_id: string }) => {
      const company = companyOf(row.id);
      return company === null ? row.owner_id === userId : memberOf.has(company);
    };
    const invited = await loadEditInvites(
      supabase,
      userId,
      known.filter((row) => !ownRight(row)).map(({ id }) => id),
    );

    const result = new Map<string, WalkthroughPermissions>();
    for (const row of known) {
      const canEdit = ownRight(row) || invited?.has(row.id);
      result.set(row.id, {
        canDelete: walkthroughCanDelete({ owner_id: row.owner_id, organization_id: companyOf(row.id) }, userId, managed),
        ...(canEdit === undefined ? {} : { canEdit }),
      });
    }
    return result;
  } catch {
    return null;
  }
}

/** Which of these other people's walkthroughs this person may change. Null: it couldn't be read. */
async function loadEditInvites(
  supabase: SupabaseServerClient,
  userId: string,
  ids: string[],
): Promise<Set<string> | null> {
  if (ids.length === 0) return new Set();
  const [shares, guests] = await Promise.all([
    // The database shows a person only the invites that are theirs, by account or by email.
    supabase
      .from("walkthrough_shares")
      .select("walkthrough_id")
      .eq("role", "editor")
      .is("revoked_at", null)
      .in("walkthrough_id", ids),
    supabase.from("walkthrough_guests").select("walkthrough_id").eq("user_id", userId).in("walkthrough_id", ids),
  ]);
  if (shares.error || guests.error) return null;
  return new Set([...(shares.data ?? []), ...(guests.data ?? [])].map((row) => String(row.walkthrough_id)));
}
