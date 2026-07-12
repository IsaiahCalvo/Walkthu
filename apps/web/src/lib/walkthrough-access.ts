import "server-only";

import type { createClient } from "@/utils/supabase/server";

export type WalkthroughActorRole = "owner" | "admin" | "member" | null;

export type WalkthroughAccess = {
  walkthroughId: string;
  ownerId: string;
  organizationId: string | null;
  actorId: string;
  actorRole: WalkthroughActorRole;
  canRead: boolean;
  canWrite: boolean;
  canManage: boolean;
};

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
type GetClaimsResult = Awaited<
  ReturnType<SupabaseServerClient["auth"]["getClaims"]>
>;

export type WalkthroughAccessSupabase = {
  auth: {
    getClaims: () => Promise<GetClaimsResult>;
  };
  from: (table: string) => {
    select: (columns: string) => unknown;
  };
};

type QueryError = {
  message?: string;
};

type QueryResult<T> = {
  data: T | null;
  error: QueryError | null;
};

type WalkthroughRow = {
  id: string;
  owner_id: string;
  organization_id: string | null;
};

type OrganizationMembershipRow = {
  role: string;
};

type FilterBuilder<T> = {
  eq: (column: string, value: unknown) => FilterBuilder<T>;
  is: (column: string, value: null) => FilterBuilder<T>;
  maybeSingle: () => PromiseLike<QueryResult<T>>;
};

export async function resolveWalkthroughAccess(input: {
  supabase: WalkthroughAccessSupabase;
  walkthroughId: string;
}): Promise<WalkthroughAccess | null> {
  let session: GetClaimsResult;
  try {
    session = await input.supabase.auth.getClaims();
  } catch {
    throw new Error("Could not resolve walkthrough access.");
  }
  const actorId = session.data?.claims?.sub;
  if (session.error || typeof actorId !== "string" || !actorId) return null;

  const walkthroughQuery = input.supabase
    .from("walkthroughs")
    .select("id,owner_id,organization_id") as FilterBuilder<WalkthroughRow>;
  const { data: walkthrough, error } = await walkthroughQuery
    .eq("id", input.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) throw new Error("Could not resolve walkthrough access.");
  if (!walkthrough) return null;

  if (walkthrough.organization_id) {
    const membershipQuery = input.supabase
      .from("organization_members")
      .select("role") as FilterBuilder<OrganizationMembershipRow>;
    const { data: membership, error: membershipError } = await membershipQuery
      .eq("organization_id", walkthrough.organization_id)
      .eq("user_id", actorId)
      .eq("status", "active")
      .maybeSingle();
    if (membershipError) throw new Error("Could not resolve walkthrough access.");

    const actorRole = isOrganizationRole(membership?.role)
      ? membership.role
      : null;
    const isActiveMember = actorRole !== null;
    return {
      walkthroughId: walkthrough.id,
      ownerId: walkthrough.owner_id,
      organizationId: walkthrough.organization_id,
      actorId,
      actorRole,
      canRead: isActiveMember,
      canWrite: isActiveMember,
      canManage: actorRole === "owner" || actorRole === "admin",
    };
  }

  const isPersonalOwner =
    walkthrough.organization_id === null && walkthrough.owner_id === actorId;

  return {
    walkthroughId: walkthrough.id,
    ownerId: walkthrough.owner_id,
    organizationId: walkthrough.organization_id,
    actorId,
    actorRole: isPersonalOwner ? "owner" : null,
    canRead: isPersonalOwner,
    canWrite: isPersonalOwner,
    canManage: isPersonalOwner,
  };
}

function isOrganizationRole(
  value: unknown,
): value is Exclude<WalkthroughActorRole, null> {
  return value === "owner" || value === "admin" || value === "member";
}
