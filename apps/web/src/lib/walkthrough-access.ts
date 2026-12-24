import "server-only";

import { WALKTHROUGH_ACCESS_UNRESOLVED } from "@/lib/server-trouble";
import { lockFromRow, type WalkthroughLock } from "@/lib/walkthrough-lock-copy";
import { readWithLock } from "@/lib/walkthrough-lock-columns";
import type { createClient } from "@/utils/supabase/server";

// "guest": a live guest edit link (reads and writes, never manages).
// "editor" / "viewer": an email invite (#645). An editor writes, a viewer
// only reads; neither manages.
export type WalkthroughActorRole =
  | "owner"
  | "admin"
  | "member"
  | "guest"
  | "editor"
  | "viewer"
  | null;

export type WalkthroughAccess = {
  walkthroughId: string;
  ownerId: string;
  organizationId: string | null;
  actorId: string;
  actorRole: WalkthroughActorRole;
  canRead: boolean;
  canWrite: boolean;
  canManage: boolean;
  /** Set while the walkthrough is locked: it can be read, never changed. The
   * "can" answers above stay what they would be without the lock. */
  lock?: WalkthroughLock;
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
  rpc?: (
    fn:
      | "current_user_walkthrough_guest_role"
      | "current_user_walkthrough_share_role",
    args: { p_walkthrough_id: string },
  ) => PromiseLike<{ data: unknown; error: QueryError | null }>;
};

type QueryError = {
  code?: string;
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
    throw new Error(WALKTHROUGH_ACCESS_UNRESOLVED);
  }
  const actorId = session.data?.claims?.sub;
  if (session.error || typeof actorId !== "string" || !actorId) return null;

  const { answer: { data: walkthrough, error } } = await readWithLock((lockColumns) =>
    (input.supabase
      .from("walkthroughs")
      .select(`id,owner_id,organization_id${lockColumns}`) as FilterBuilder<WalkthroughRow>)
      .eq("id", input.walkthroughId)
      .is("deleted_at", null)
      .maybeSingle());

  if (error) throw new Error(WALKTHROUGH_ACCESS_UNRESOLVED);
  if (!walkthrough) return null;
  const lock = lockFromRow(walkthrough);

  if (walkthrough.organization_id) {
    const membershipQuery = input.supabase
      .from("organization_members")
      .select("role") as FilterBuilder<OrganizationMembershipRow>;
    const { data: membership, error: membershipError } = await membershipQuery
      .eq("organization_id", walkthrough.organization_id)
      .eq("user_id", actorId)
      .eq("status", "active")
      .maybeSingle();
    if (membershipError) throw new Error(WALKTHROUGH_ACCESS_UNRESOLVED);

    const memberRole = isOrganizationRole(membership?.role)
      ? membership.role
      : null;
    const actorRole =
      memberRole ??
      (await guestRole(input.supabase, walkthrough.id)) ??
      (await inviteRole(input.supabase, walkthrough.id));
    return {
      walkthroughId: walkthrough.id,
      ownerId: walkthrough.owner_id,
      organizationId: walkthrough.organization_id,
      actorId,
      actorRole,
      canRead: actorRole !== null,
      canWrite: actorRole !== null && actorRole !== "viewer",
      canManage: actorRole === "owner" || actorRole === "admin",
      ...(lock ? { lock } : {}),
    };
  }

  const isPersonalOwner =
    walkthrough.organization_id === null && walkthrough.owner_id === actorId;
  const actorRole: WalkthroughActorRole = isPersonalOwner
    ? "owner"
    : ((await guestRole(input.supabase, walkthrough.id)) ??
      (await inviteRole(input.supabase, walkthrough.id)));

  return {
    walkthroughId: walkthrough.id,
    ownerId: walkthrough.owner_id,
    organizationId: walkthrough.organization_id,
    actorId,
    actorRole,
    canRead: actorRole !== null,
    canWrite: actorRole !== null && actorRole !== "viewer",
    canManage: isPersonalOwner,
    ...(lock ? { lock } : {}),
  };
}

// A live guest edit link counts as an editor; the database reads the link
// each time, so a turned-off or run-out link answers null.
async function guestRole(
  supabase: WalkthroughAccessSupabase,
  walkthroughId: string,
): Promise<"guest" | null> {
  if (!supabase.rpc) return null;
  const { data, error } = await supabase.rpc(
    "current_user_walkthrough_guest_role",
    { p_walkthrough_id: walkthroughId },
  );
  if (error) throw new Error(WALKTHROUGH_ACCESS_UNRESOLVED);
  return data === "editor" ? "guest" : null;
}

// An email invite (#645): "editor" needs the invite claimed by the signed-in
// account (the details load claims it); otherwise the invited email reads.
async function inviteRole(
  supabase: WalkthroughAccessSupabase,
  walkthroughId: string,
): Promise<"editor" | "viewer" | null> {
  if (!supabase.rpc) return null;
  const { data, error } = await supabase.rpc(
    "current_user_walkthrough_share_role",
    { p_walkthrough_id: walkthroughId },
  );
  // Fail closed to "no invite" rather than blocking every other kind of
  // access, e.g. before the database half of invites is live.
  if (error) {
    console.warn("[walkthrough-access] invite role lookup failed", error.message);
    return null;
  }
  return data === "editor" || data === "viewer" ? data : null;
}

function isOrganizationRole(
  value: unknown,
): value is Exclude<WalkthroughActorRole, null> {
  return value === "owner" || value === "admin" || value === "member";
}
