import { createClient } from "@/utils/supabase/client";

/**
 * The company a person's whole Kal Voe account belongs to (Settings, Company,
 * KAL-1088): one list of people with roles, seats, a shared storage pool and
 * a log, the same one in Survey, Walkthru and Plot. It lives in the shared
 * `public` schema, and its functions check the caller's role themselves. The
 * words and calls are Survey's (src/services/companyService.js). Walkthru's own
 * older organization tables are another thing: joining here shares no walk.
 */
export type CompanyRole = "owner" | "admin" | "member";
export type Company = {
  id: string; name: string; my_role: CompanyRole; my_seat_paid: boolean; member_count: number; seat_limit: number; seats_used: number;
  storage_used_bytes: number; storage_limit_bytes: number; billing_status: string;
};
export type CompanyMember = { user_id: string; email: string; full_name: string | null; role: CompanyRole; last_sign_in_at: string | null; storage_bytes: number };
export type CompanyInvite = { id: string; email: string; role: CompanyRole; created_at: string; expires_at: string };
export type MyCompanyInvite = { id: string; organization_name: string; role: CompanyRole; invited_by_email: string | null };
export type CompanyActivity = {
  id: number; actor_id: string | null; actor_email: string | null; action: string; target_type: string | null; target_label: string | null;
  details: Record<string, unknown> | null; created_at: string;
};
export const ACTIVITY_PAGE_SIZE = 50;

// What each logged action reads as in the list ("Olive renamed a project").
const ACTION_WORDS: Record<string, string> = Object.freeze({
  "company.created": "created the company",
  "company.renamed": "renamed the company",
  "member.invited": "invited",
  "member.invite_canceled": "canceled the invite for",
  "member.invite_declined": "declined the invite",
  "member.joined": "joined the company",
  "member.role_changed": "changed the role of",
  "member.removed": "removed",
  "member.left": "left the company",
  "project.created": "created project",
  "project.renamed": "renamed project",
  "project.archived": "archived project",
  "project.restored": "restored project",
  "project.deleted": "deleted project",
  "project.shared": "shared project",
  "project.role_changed": "changed access to project",
  "project.unshared": "removed access to project",
  "project.invite_sent": "sent an invite to project",
  "document.uploaded": "uploaded",
  "document.renamed": "renamed",
  "document.moved": "moved",
  "document.deleted": "deleted",
  "document.edited": "marked up",
  "document.shared": "shared",
  "document.role_changed": "changed access to",
  "document.unshared": "removed access to",
  "domain.added": "added the domain",
  "domain.verified": "proved the domain",
  "domain.removed": "removed the domain",
  "sso.connected": "connected company sign-in",
  "sso.updated": "updated company sign-in",
  "sso.disconnected": "disconnected company sign-in",
  "sso.required": "required company sign-in",
  "sso.optional": "stopped requiring company sign-in",
  "billing.updated": "updated the company plan",
});
const BILLING_WORDS: Record<string, string> = Object.freeze({ active: "paid", trialing: "on trial", past_due: "payment due", canceled: "ended", none: "not paid" });

// Filter chips in the log. Each matches an action prefix.
export const ACTIVITY_KINDS = [
  { id: "all", label: "Everything", prefix: "" },
  { id: "people", label: "People", prefix: "member." },
  { id: "sharing", label: "Sharing", prefix: "" },
  { id: "projects", label: "Projects", prefix: "project." },
  { id: "documents", label: "Documents", prefix: "document." },
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]["id"];

const ROLE_WORDS: Record<string, string> = Object.freeze({ owner: "Owner", admin: "Admin", member: "Member", editor: "Editor", viewer: "Viewer" });
export const roleLabel = (role: unknown): string => ROLE_WORDS[String(role)] || (role ? String(role) : "");

export function describeActivity(row: CompanyActivity): { verb: string; target: string; extra: string } {
  const action = String(row?.action || "");
  const verb = ACTION_WORDS[action] || action.replace(/[._]/g, " ");
  const d: Record<string, unknown> = row?.details && typeof row.details === "object" ? row.details : {};
  const target = row?.target_label || "";
  let extra = "";
  if (action === "member.role_changed" && d.from && d.to) extra = `from ${roleLabel(d.from)} to ${roleLabel(d.to)}`;
  else if (action === "member.invited" && d.role) extra = `as ${roleLabel(d.role).toLowerCase()}`;
  else if (action === "member.removed" && Number(d.projects_handed_off) > 0 && d.handoff_to) {
    extra = `${d.projects_handed_off} project${d.projects_handed_off === 1 ? "" : "s"} handed to ${d.handoff_to}`;
  } else if (/\.(shared|role_changed|unshared|invite_sent)$/.test(action) && d.person) {
    extra = action.endsWith("unshared") ? `for ${d.person}` : `with ${d.person}${d.role ? ` as ${roleLabel(d.role).toLowerCase()}` : ""}`;
  } else if (/\.renamed$/.test(action) && d.from) extra = `from ${d.from}`;
  // Self events name nobody else.
  const selfOnly = action === "member.joined" || action === "member.left" || action === "member.invite_declined"
    || action === "sso.disconnected";
  if (action.startsWith("sso.") && Array.isArray(d.domains)) extra = `for ${d.domains.join(", ")}`;
  if (action === "billing.updated") {
    const state = BILLING_WORDS[String(d.status)] || "";
    extra = d.status === "canceled" ? "(ended)" : `to ${d.seats} seats${state ? ` (${state})` : ""}`;
    return { verb, target: "", extra };
  }
  return { verb, target: selfOnly ? "" : target, extra };
}

export function activitySentence(row: CompanyActivity): string {
  const who = row?.actor_email || "Someone";
  const { verb, target, extra } = describeActivity(row);
  return [who, verb, target, extra].filter(Boolean).join(" ");
}

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  // A cell starting with = + - @ would run as a formula in Excel.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function activityToCsv(rows: readonly CompanyActivity[]) {
  const head = ["When (UTC)", "Person", "Action", "What", "Details"];
  const lines = [head.join(",")];
  for (const row of rows) {
    const { extra } = describeActivity(row);
    lines.push([
      row.created_at, row.actor_email || "", row.action, row.target_label || "", extra,
    ].map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function formatBytesShort(bytes: unknown) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return `${v >= 10 || Number.isInteger(v) ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

type Answer = { data: unknown; error: { message?: string } | null };

// The database writes its refusals for people, so its own words are shown.
function unwrap<T>({ data, error }: Answer, fallback: string): T {
  if (error) throw new Error(error.message || fallback);
  return data as T;
}
const db = () => createClient().schema("public");
const call = async <T>(name: string, args: Record<string, unknown> | undefined, fallback: string): Promise<T> =>
  unwrap<T>(await db().rpc(name, args) as Answer, fallback);

export const getMyCompany = () => call<Company | null>("get_my_organization", undefined, "Could not load your company.");
export const createCompany = (name: string) => call<unknown>("create_organization", { p_name: name }, "Could not create the company.");
export const renameCompany = (org: string, name: string) => call<unknown>("rename_organization", { p_org: org, p_name: name }, "Could not rename the company.");
export const listCompanyMembers = async (org: string) => (await call<CompanyMember[] | null>("list_organization_members", { p_org: org }, "Could not load the people list.")) ?? [];
export const inviteToCompany = (org: string, email: string, role: CompanyRole) =>
  call<string | null>("invite_organization_member", { p_org: org, p_email: email, p_role: role }, `Could not invite ${email}.`);
export const cancelCompanyInvite = (id: string) => call<unknown>("revoke_organization_invite", { p_invite: id }, "Could not cancel the invite.");
export const myCompanyInvites = async () => (await call<MyCompanyInvite[] | null>("my_organization_invites", undefined, "Could not load your invites.")) ?? [];
export const acceptCompanyInvite = (id: string) => call<unknown>("accept_organization_invite", { p_invite: id }, "Could not join the company.");
export const declineCompanyInvite = (id: string) => call<unknown>("decline_organization_invite", { p_invite: id }, "Could not decline the invite.");
export const setCompanyRole = (org: string, user: string, role: CompanyRole) =>
  call<unknown>("set_organization_member_role", { p_org: org, p_user: user, p_role: role }, "Could not change the role.");
/** Answers how many projects were handed over. */
export const removeFromCompany = (org: string, user: string, handoffTo: string | null) =>
  call<number | null>("remove_organization_member", { p_org: org, p_user: user, p_handoff_to: handoffTo }, "Could not remove this person.");
export const leaveCompany = (org: string) => call<unknown>("leave_organization", { p_org: org }, "Could not leave the company.");
export const deleteCompany = (org: string) => call<unknown>("delete_organization", { p_org: org }, "Could not delete the company.");

export async function listCompanyInvites(org: string): Promise<CompanyInvite[]> {
  return unwrap<CompanyInvite[] | null>(await db()
    .from("organization_invites")
    .select("id, email, role, created_at, expires_at")
    .eq("organization_id", org)
    .is("accepted_at", null).is("revoked_at", null).is("declined_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false }) as Answer, "Could not load invites.") ?? [];
}

/** One page of the log, newest first. `beforeId` pages backwards. */
export async function listCompanyActivity(org: string, { beforeId = null, actorId = null, kind = "all", limit = ACTIVITY_PAGE_SIZE }: {
  beforeId?: number | null; actorId?: string | null; kind?: ActivityKind; limit?: number;
} = {}): Promise<CompanyActivity[]> {
  let query = db()
    .from("organization_activity")
    .select("id, actor_id, actor_email, action, target_type, target_label, project_id, document_id, details, created_at")
    .eq("organization_id", org)
    .order("id", { ascending: false })
    .limit(limit);
  if (beforeId) query = query.lt("id", beforeId);
  if (actorId) query = query.eq("actor_id", actorId);
  const prefix = ACTIVITY_KINDS.find((one) => one.id === kind)?.prefix;
  if (prefix) query = query.like("action", `${prefix}%`);
  else if (kind === "sharing") {
    query = query.or("action.like.*.shared,action.like.*.unshared,action.like.*_changed,action.like.*.invite_sent").not("action", "like", "member.%");
  }
  return unwrap<CompanyActivity[] | null>(await query as Answer, "Could not load the activity log.") ?? [];
}

export type InviteMail = "sent" | "recent" | "needs-plan" | "failed";
/** Tells the person by email. A mail that fails never undoes the invite, which still waits in their Settings, Company. */
export async function emailCompanyInvite(inviteId: string, inviterName: string): Promise<InviteMail> {
  try {
    const { data, error } = await createClient().functions.invoke("send-invite-email", {
      body: { companyInviteId: inviteId, inviterName, appOrigin: window.location.origin },
    });
    if (!error && (data as { sent?: boolean } | null)?.sent) return "sent";
    const status = (error as { context?: { status?: number } } | null)?.context?.status;
    return status === 403 ? "needs-plan" : status === 409 ? "recent" : "failed";
  } catch {
    return "failed";
  }
}

/** The line over the people list, from how each email went. */
export function inviteEmailSummary(results: readonly { address: string; mail: InviteMail }[]): string {
  const by = (kind: InviteMail) => results.filter((one) => one.mail === kind).map((one) => one.address);
  const [sent, recent, plan, failed] = [by("sent"), by("recent"), by("needs-plan"), by("failed")];
  const quiet = [...plan, ...failed];
  return [
    sent.length ? `Invited ${sent.join(", ")}. We emailed them; they join from Settings, Company.` : "",
    recent.length ? `We emailed ${recent.join(", ")} a few minutes ago, so no second email went out. You can email them again 10 minutes after the last one.` : "",
    quiet.length ? `Invited ${quiet.join(", ")}. ${plan.length && !failed.length
      ? "Invite emails need Pro or a paid company plan, so tell them to sign in and open Settings, Company."
      : "The email did not go out, so tell them to sign in and open Settings, Company."}` : "",
  ].filter(Boolean).join(" ");
}

/** The company's name as part of a file name: accents off, letters of any alphabet kept. */
export function companyFileSlug(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "company";
}

// Seats on one bill: $30 a person a month, three at least, and never fewer
// than the people and open invites already holding one (the server checks too).
export const SEAT_PRICE_USD = 30;
export const minSeatsFor = (company: Pick<Company, "seats_used">) => Math.max(3, Number(company.seats_used) || 0);
export const seatsCost = (seats: number) => `$${(Math.max(0, Math.floor(seats || 0)) * SEAT_PRICE_USD).toLocaleString("en-US")} a month`;

async function billingAddress(name: string, body: Record<string, unknown>): Promise<string> {
  const { data, error } = await createClient().functions.invoke(name, { body });
  const answer = (error
    ? await (error as { context?: Response }).context?.json?.().catch(() => null)
    : data) as { url?: string; error?: string } | null;
  if (error || answer?.error || !answer?.url) throw new Error(answer?.error || "Could not open billing. Try again.");
  return answer.url;
}
const backHere = () => `${window.location.origin}/?section=settings&tab=company`;
export const companyCheckoutUrl = (org: string, seats: number) =>
  billingAddress("create-checkout-session", { tier: "enterprise", billingPeriod: "monthly", orgId: org, seats, returnUrl: backHere() });
/** The card and the seat count live with whoever paid. */
export const companyBillingUrl = () => billingAddress("create-portal-session", { returnUrl: backHere() });
