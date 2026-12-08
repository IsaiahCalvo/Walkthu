import { randomBytes } from "crypto";

export type OrganizationRole = "owner" | "admin" | "member";
export type OrganizationBillingStatus =
  | "pending"
  | "active"
  | "past_due"
  | "cancelled";

export type OrganizationSummary = {
  id: string;
  name: string;
  slug: string;
  billingStatus: OrganizationBillingStatus;
  seatCount: number;
  role: OrganizationRole;
  activeMembers: number;
  pendingInvites: number;
  stripeCustomerId: string | null;
};

export type OrganizationMember = {
  id: string;
  userId: string;
  email: string | null;
  role: OrganizationRole;
  status: "active" | "removed";
  joinedAt: string | null;
};

export type OrganizationInvite = {
  id: string;
  email: string;
  role: Exclude<OrganizationRole, "owner">;
  status: "pending" | "accepted" | "revoked" | "expired";
  token: string;
  createdAt: string;
  /** When an unopened invite ends. Older rows may have none. */
  expiresAt?: string | null;
};

export type OrganizationWorkspace = OrganizationSummary & {
  members: OrganizationMember[];
  invites: OrganizationInvite[];
};

type SupabaseLike = {
  from: (table: string) => {
    select?: (columns?: string) => unknown;
    insert?: (
      values: Record<string, unknown> | Array<Record<string, unknown>>,
    ) => unknown;
  };
};

export function organizationSlugFromName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  if (slug) return slug;
  return `workspace-${randomBytes(3).toString("hex")}`;
}

export function normalizeOrganizationRole(raw: unknown): OrganizationRole {
  return raw === "owner" || raw === "admin" || raw === "member" ? raw : "member";
}

const ORGANIZATION_ROLE_RANK: Record<OrganizationRole, number> = {
  member: 1,
  admin: 2,
  owner: 3,
};

export function resolveAcceptedOrganizationRole(
  existingRole: OrganizationRole | null,
  invitedRole: Exclude<OrganizationRole, "owner">,
): OrganizationRole {
  if (!existingRole) return invitedRole;
  return ORGANIZATION_ROLE_RANK[existingRole] >=
    ORGANIZATION_ROLE_RANK[invitedRole]
    ? existingRole
    : invitedRole;
}

export function canManageWorkspace(role: OrganizationRole): boolean {
  return role === "owner" || role === "admin";
}

export function canManageBilling(role: OrganizationRole): boolean {
  return role === "owner";
}

export function canRemoveMember(
  actorRole: OrganizationRole,
  targetRole: OrganizationRole,
): boolean {
  if (!canManageWorkspace(actorRole)) return false;
  return targetRole !== "owner";
}

export function seatAvailability(input: {
  activeMembers: number;
  pendingInvites: number;
  paidSeats: number;
}): { usedSeats: number; openSeats: number; hasOpenSeat: boolean } {
  const usedSeats = Math.max(0, input.activeMembers) + Math.max(0, input.pendingInvites);
  const openSeats = Math.max(0, input.paidSeats - usedSeats);
  return {
    usedSeats,
    openSeats,
    hasOpenSeat: openSeats > 0,
  };
}

export function createInviteToken(): string {
  return randomBytes(24).toString("base64url");
}

export function normalizeInviteEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidInviteEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeInviteEmail(email));
}

function readOne<T>(result: unknown): Promise<{ data: T | null; error: { message: string } | null }> {
  return Promise.resolve(result as { data: T | null; error: { message: string } | null });
}

function selectSingle<T>(query: unknown): Promise<{ data: T | null; error: { message: string } | null }> {
  const withSelect = query as { select?: (columns?: string) => unknown };
  const selected = typeof withSelect.select === "function" ? withSelect.select("*") : query;
  const withSingle = selected as { single?: () => unknown };
  return readOne<T>(typeof withSingle.single === "function" ? withSingle.single() : selected);
}

export async function createPendingEnterpriseOrganization(input: {
  supabase: SupabaseLike;
  userId: string;
  companyName: string;
}): Promise<
  | { ok: true; organizationId: string; organizationName: string; slug: string }
  | { ok: false; reason: string }
> {
  const organizationName = input.companyName.trim();
  if (!organizationName) return { ok: false, reason: "Company name is required." };
  if (organizationName.length > 120) {
    return { ok: false, reason: "Company name must be 120 characters or less." };
  }

  const baseSlug = organizationSlugFromName(organizationName);
  const slug = `${baseSlug}-${randomBytes(2).toString("hex")}`.slice(0, 65);
  const insert = input.supabase.from("organizations").insert?.({
    name: organizationName,
    slug,
    plan: "enterprise",
    billing_status: "pending",
    seat_count: 3,
    created_by: input.userId,
  });
  const { data, error } = await selectSingle<{ id: string }>(insert);
  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Could not create workspace." };
  }
  return { ok: true, organizationId: data.id, organizationName, slug };
}

type QueryResult<T> = { data: T | null; error: { message: string } | null };

async function queryResult<T>(value: unknown): Promise<QueryResult<T>> {
  return Promise.resolve(value as QueryResult<T>);
}

export async function getActiveOrganizationWorkspace(input: {
  supabase: SupabaseLike;
  userId: string;
}): Promise<OrganizationWorkspace | null> {
  const memberQuery = input.supabase
    .from("organization_members")
    .select?.(
      "id,organization_id,user_id,email,role,status,joined_at,organizations(id,name,slug,billing_status,seat_count,stripe_customer_id)",
    );
  const memberFiltered = (
    memberQuery as {
      eq?: (column: string, value: unknown) => unknown;
    }
  )
    .eq?.("user_id", input.userId) as {
    eq?: (column: string, value: unknown) => unknown;
  };
  const memberActive = memberFiltered.eq?.("status", "active") as {
    limit?: (count: number) => unknown;
  };
  const memberLimited = memberActive.limit?.(1) as { maybeSingle?: () => unknown };
  const { data: row } = await queryResult<{
    id: string;
    organization_id: string;
    role: string;
    organizations:
      | {
          id: string;
          name: string;
          slug: string;
          billing_status: OrganizationBillingStatus;
          seat_count: number;
          stripe_customer_id: string | null;
        }
      | Array<{
          id: string;
          name: string;
          slug: string;
          billing_status: OrganizationBillingStatus;
          seat_count: number;
          stripe_customer_id: string | null;
        }>;
  }>(memberLimited.maybeSingle?.());
  if (!row) return null;

  const organization = Array.isArray(row.organizations)
    ? row.organizations[0]
    : row.organizations;
  if (!organization) return null;

  const [members, invites] = await Promise.all([
    listOrganizationMembers(input.supabase, organization.id),
    listOrganizationInvites(input.supabase, organization.id),
  ]);

  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    billingStatus: organization.billing_status,
    seatCount: organization.seat_count,
    role: normalizeOrganizationRole(row.role),
    activeMembers: members.length,
    pendingInvites: invites.filter((invite) => companyInviteIsLive(invite)).length,
    stripeCustomerId: organization.stripe_customer_id,
    members,
    invites,
  };
}

async function listOrganizationMembers(
  supabase: SupabaseLike,
  organizationId: string,
): Promise<OrganizationMember[]> {
  const selected = supabase
    .from("organization_members")
    .select?.("id,user_id,email,role,status,joined_at") as {
    eq?: (column: string, value: unknown) => unknown;
  };
  const byOrg = selected.eq?.("organization_id", organizationId) as {
    eq?: (column: string, value: unknown) => unknown;
  };
  const active = byOrg.eq?.("status", "active") as {
    order?: (column: string, options?: Record<string, unknown>) => unknown;
  };
  const { data } = await queryResult<
    Array<{
      id: string;
      user_id: string;
      email: string | null;
      role: string;
      status: "active" | "removed";
      joined_at: string | null;
    }>
  >(active.order?.("created_at", { ascending: true }) ?? active);
  return (data ?? []).map((member) => ({
    id: member.id,
    userId: member.user_id,
    email: member.email,
    role: normalizeOrganizationRole(member.role),
    status: member.status,
    joinedAt: member.joined_at,
  }));
}

async function listOrganizationInvites(
  supabase: SupabaseLike,
  organizationId: string,
): Promise<OrganizationInvite[]> {
  const selected = supabase
    .from("organization_invites")
    .select?.("id,invited_email,role,status,token,created_at,expires_at") as {
    eq?: (column: string, value: unknown) => unknown;
  };
  const byOrg = selected.eq?.("organization_id", organizationId) as {
    eq?: (column: string, value: unknown) => unknown;
  };
  const pending = byOrg.eq?.("status", "pending") as {
    order?: (column: string, options?: Record<string, unknown>) => unknown;
  };
  const { data } = await queryResult<
    Array<{
      id: string;
      invited_email: string;
      role: string;
      status: "pending" | "accepted" | "revoked" | "expired";
      token: string;
      created_at: string;
      expires_at?: string | null;
    }>
  >(pending.order?.("created_at", { ascending: false }) ?? pending);
  return (data ?? []).map((invite) => ({
    id: invite.id,
    email: invite.invited_email,
    role: normalizeOrganizationRole(invite.role) === "admin" ? "admin" : "member",
    status: invite.status,
    token: invite.token,
    createdAt: invite.created_at,
    expiresAt: invite.expires_at ?? null,
  }));
}

/** A pending Company invite that can still be accepted. An ended one holds
 * no seat (invites retest Dec 8). */
export function companyInviteIsLive(
  invite: Pick<OrganizationInvite, "status" | "expiresAt">,
  now = Date.now(),
): boolean {
  if (invite.status !== "pending") return false;
  if (!invite.expiresAt) return true;
  const end = Date.parse(invite.expiresAt);
  return !Number.isFinite(end) || end > now;
}
