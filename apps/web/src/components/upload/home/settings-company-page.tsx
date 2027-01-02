"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTryAgainWhenBack } from "@/components/try-again-button";
import { saveBlob } from "@/components/viewer/export-download";
import {
  ACTIVITY_KINDS, ACTIVITY_PAGE_SIZE, acceptCompanyInvite, activitySentence, activityToCsv, cancelCompanyInvite, companyBillingUrl, companyCheckoutUrl, companyFileSlug,
  createCompany, declineCompanyInvite, deleteCompany, emailCompanyInvite, formatBytesShort, getMyCompany, inviteEmailSummary, inviteToCompany, leaveCompany,
  listCompanyActivity, listCompanyInvites, listCompanyMembers, minSeatsFor, myCompanyInvites, removeFromCompany, renameCompany, roleLabel, SEAT_PRICE_USD, seatsCost, setCompanyRole,
  type ActivityKind, type Company, type CompanyActivity, type CompanyInvite, type CompanyMember, type CompanyRole, type InviteMail, type MyCompanyInvite,
} from "@/lib/company";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { settingLabel } from "@/vendor/survey-home/settingsSections.js";
import type { SettingsUser } from "./home-types";
import { Button, Empty, Failed, LinkButton, Part, Pick, Row, useSettings, Waiting } from "./settings-rows";

/**
 * Settings > Company, as Survey's CompanyPanel.jsx (KAL-1088): one list of a
 * company's people with roles, invites by email, seats, the shared storage
 * pool and the log of who did what. It is the same company in all three apps.
 * The database checks every step's role itself (lib/company.ts); the buttons
 * here are left out for people who could not use them. Signing in through the
 * company (its domains and its login system) is set up in Survey.
 */

const ROLE_OPTIONS: { value: CompanyRole; label: string }[] = [{ value: "member", label: "Member" }, { value: "admin", label: "Admin" }, { value: "owner", label: "Owner" }];
const INVITE_ROLES = ROLE_OPTIONS.slice(0, 2);
const CSV_MAX_ROWS = 10_000;
const SIGN_ON_SETUP = "https://survey.kalvoe.com/?settings=company";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const localDay = (now = new Date()) => [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
const addressesIn = (typed: string) => [...new Set(typed.split(/[\s,;]+/).map((one) => one.trim().toLowerCase()).filter(Boolean))];
const personName = (one: CompanyMember) => one.full_name || one.email;
const myName = (user: SettingsUser) => user.displayName || user.email || "";

const Face = ({ children }: { children: ReactNode }) => <span className="settings-company-face">{children}</span>;

/** Runs a change: one at a time, with what came of it at the top of the page. */
function useChange(after: () => Promise<void>) {
  const { fail, say } = useSettings();
  const [busy, setBusy] = useState(false);
  const run = async (change: () => Promise<unknown>, done = "") => {
    setBusy(true);
    fail("");
    try {
      await change();
      if (done) say(done);
      await after();
    } catch (error) {
      fail(failureWords("That change was not saved", error));
    } finally {
      setBusy(false);
    }
  };
  return { busy, setBusy, run };
}

export function CompanyPage() {
  const { user } = useSettings();
  return user ? <MyCompany user={user} /> : null;
}

function MyCompany({ user }: { user: SettingsUser }) {
  const [company, setCompany] = useState<Company | null | undefined>(undefined); // undefined while it is read
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [invites, setInvites] = useState<CompanyInvite[]>([]);
  const [problem, setProblem] = useState("");
  const [version, setVersion] = useState(0);
  const reload = useCallback(async () => {
    setVersion((n) => n + 1);
    try {
      const next = await getMyCompany();
      const admin = next?.my_role === "owner" || next?.my_role === "admin";
      const [people, open] = next ? await Promise.all([listCompanyMembers(next.id), admin ? listCompanyInvites(next.id) : []]) : [[], []];
      setMembers(people);
      setInvites(open);
      setCompany(next ?? null);
      setProblem("");
    } catch (error) {
      setProblem(failureWords("Could not load your company.", error));
    }
  }, []);
  useEffect(() => { queueMicrotask(() => void reload()); }, [reload]);

  // A failed read is not "no company": never offer to start one over it.
  if (company === undefined) {
    return <Part>{problem ? <Failed onRetry={() => { setProblem(""); void reload(); }}>{problem}</Failed> : <Waiting rows={3} label="Loading your company…" />}</Part>;
  }
  if (!company) return <NoCompany onChanged={reload} />;
  const owner = company.my_role === "owner";
  const admin = owner || company.my_role === "admin";
  const paid = company.billing_status === "active" || company.billing_status === "trialing";
  return (
    <>
      <About company={company} admin={admin} owner={owner} paid={paid} reload={reload} />
      <People company={company} members={members} invites={invites} admin={admin} owner={owner} user={user} reload={reload} />
      {admin ? (
        <Part>
          <Row name="Company sign-in" line="Let people sign in through your company’s own login. It is set up in Survey, and holds in all three apps."><LinkButton href={SIGN_ON_SETUP} label="Set up company sign-in in Survey">Open Survey</LinkButton></Row>
        </Part>
      ) : null}
      {admin ? <Activity company={company} members={members} version={version} /> : null}
      <Leave company={company} owner={owner} paid={paid} last={members.filter((one) => one.role === "owner").length <= 1} reload={reload} />
    </>
  );
}

/* ---------- No company yet ---------- */
function NoCompany({ onChanged }: { onChanged: () => Promise<void> }) {
  const { fail } = useSettings();
  const [invites, setInvites] = useState<MyCompanyInvite[]>([]);
  const [name, setName] = useState("");
  const { busy, run } = useChange(onChanged);
  useEffect(() => {
    let live = true;
    myCompanyInvites().then((rows) => { if (live) setInvites(rows); }, (error: unknown) => { if (live) fail(failureWords("Could not check for company invites", error)); });
    return () => { live = false; };
  }, [fail]);
  return (
    <div className="kvset-page" data-setting="company-start">
      {invites.length ? (
        <Part title="You are invited">
          {invites.map((one) => (
            <Row key={one.id} name={one.organization_name} line={`${one.invited_by_email ? `${one.invited_by_email} invited you` : "You are invited"} as ${roleLabel(one.role).toLowerCase()}.`}>
              <Button
                disabled={busy} aria-label={`Decline ${one.organization_name}`}
                onClick={() => void run(async () => { await declineCompanyInvite(one.id); setInvites((rows) => rows.filter((row) => row.id !== one.id)); }, "Invite declined.")}
              >
                Decline
              </Button>
              <Button kind="accent" disabled={busy} aria-label={`Join ${one.organization_name}`} onClick={() => void run(() => acceptCompanyInvite(one.id), `You joined ${one.organization_name}.`)}>Join</Button>
            </Row>
          ))}
        </Part>
      ) : null}
      <Part title="Start a company">
        <form className="kvset-form" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void run(() => createCompany(name.trim()), "Your company is ready. Invite your people below."); }}>
          <p className="kvset-line !m-0">One list of your people for Survey, Walkthru and Plot, with roles, shared storage and a log of who did what. To join a company instead, ask its admin to invite you by email. Joining shares none of your walks.</p>
          <label className="kvset-field">Company name
            <input className="kvset-input" value={name} maxLength={120} placeholder="Acme Builders" onChange={(event) => setName(event.target.value)} disabled={busy} />
          </label>
          <div className="kvset-buttons"><Button type="submit" kind="accent" disabled={busy || !name.trim()}>Create</Button></div>
        </form>
      </Part>
    </div>
  );
}

/* ---------- The company itself ---------- */
function About({ company, admin, owner, paid, reload }: { company: Company; admin: boolean; owner: boolean; paid: boolean; reload: () => Promise<void> }) {
  const [name, setName] = useState<string | null>(null);
  const { busy, run } = useChange(reload);
  const due = company.billing_status === "past_due";
  const full = company.storage_limit_bytes > 0 ? Math.min(100, (company.storage_used_bytes / company.storage_limit_bytes) * 100) : 0;
  return (
    <Part>
      {name !== null ? (
        <form className="kvset-form" onSubmit={(event) => { event.preventDefault(); void run(async () => { await renameCompany(company.id, name.trim()); setName(null); }, "Company renamed."); }}>
          <label className="kvset-field">Company name
            <input className="kvset-input" value={name} maxLength={120} autoFocus onChange={(event) => setName(event.target.value)} disabled={busy} />
          </label>
          <div className="kvset-buttons">
            <Button type="submit" kind="accent" disabled={busy || !name.trim()}>Save</Button>
            <Button onClick={() => setName(null)} disabled={busy}>Cancel</Button>
          </div>
        </form>
      ) : (
        <Row name={company.name} line={`You are ${{ owner: "an owner", admin: "an admin", member: "a member" }[company.my_role]}.`}>
          {admin ? <Button onClick={() => setName(company.name)}>Rename</Button> : null}
        </Row>
      )}
      <div className="kvset-row">
        <div className="kvset-words">
          <div className="kvset-name">Shared storage</div>
          <div className="kvset-meter" role="meter" aria-label="Shared storage" aria-valuemin={0} aria-valuemax={company.storage_limit_bytes} aria-valuenow={company.storage_used_bytes}>
            <span style={{ width: `${Math.max(full, company.storage_used_bytes > 0 ? 1 : 0)}%` }} />
          </div>
        </div>
        <div className="kvset-control"><span className="kvset-state">{formatBytesShort(company.storage_used_bytes)} of {formatBytesShort(company.storage_limit_bytes)}</span></div>
      </div>
      <Row name="Company plan" state={paid ? "Enterprise" : due ? "Payment due" : "Not paid yet"} stateTone={due ? "bad" : ""} />
      <Billing key={`${company.seat_limit}:${company.seats_used}`} company={company} paid={paid || due} owner={owner} />
    </Part>
  );
}

// The owner pays for the whole company on one bill: a seat count, then the
// checkout page. The payments listener turns the seats on. The store apps show
// nothing of it (lib/purchase-ui.ts).
function Billing({ company, paid, owner }: { company: Company; paid: boolean; owner: boolean }) {
  const { fail } = useSettings();
  const least = minSeatsFor(company);
  const [seats, setSeats] = useState(String(Math.max(least, company.seat_limit || 0)));
  const [opening, setOpening] = useState(false);
  const [hidden] = useState(() => purchaseUiHidden());
  if (hidden) return null;
  const count = Math.floor(Number(seats));
  const valid = Number.isFinite(count) && count >= least && count <= 1000;
  const open = async (address: () => Promise<string>) => {
    setOpening(true);
    fail("");
    try {
      window.location.href = await address();
    } catch (error) {
      fail(failureWords("Could not open billing", error));
    } finally {
      setOpening(false);
    }
  };
  if (paid) {
    return owner ? (
      <Row name="Seats and card" line="Only the owner who paid can open it."><Button disabled={opening} aria-label="Manage the company's billing" onClick={() => void open(companyBillingUrl)}>Manage</Button></Row>
    ) : null;
  }
  if (!owner) return <Row name="Plan" line="Until an owner pays for the company plan, everyone keeps their own plan." />;
  return (
    <form className="kvset-form" onSubmit={(event) => { event.preventDefault(); if (valid && !opening) void open(() => companyCheckoutUrl(company.id, count)); }}>
      <label className="kvset-field">Seats
        <input type="number" inputMode="numeric" min={least} max={1000} step={1} value={seats} className="kvset-input !w-[90px]" onChange={(event) => setSeats(event.target.value)} disabled={opening} />
      </label>
      <p className="kvset-line !m-0">{valid ? `${seatsCost(count)}, $${SEAT_PRICE_USD} per person. ` : `At least ${least} seats. `}Everyone in a seat gets Survey Enterprise. Until then, people keep their own plan.</p>
      <div className="kvset-buttons"><Button type="submit" kind="accent" disabled={opening || !valid}>{valid ? `Pay for ${count} seats` : "Pay for seats"}</Button></div>
    </form>
  );
}

/* ---------- People ---------- */
function People({ company, members, invites, admin, owner, user, reload }: {
  company: Company; members: CompanyMember[]; invites: CompanyInvite[]; admin: boolean; owner: boolean; user: SettingsUser; reload: () => Promise<void>;
}) {
  const { ask, fail, say } = useSettings();
  const [emails, setEmails] = useState("");
  const [inviteRole, setInviteRole] = useState<CompanyRole>("member");
  const [removing, setRemoving] = useState(""); // the person the card under their row asks about
  const [handoff, setHandoff] = useState<string | null>(user.id);
  const { busy, setBusy, run } = useChange(reload);
  const admins = members.filter((one) => one.role !== "member");
  const seatsLeft = Math.max(0, company.seat_limit - company.seats_used);

  const sendInvites = async (event: FormEvent) => {
    event.preventDefault();
    const list = addressesIn(emails);
    if (!list.length) return;
    setBusy(true);
    fail("");
    const sent: { address: string; mail: InviteMail }[] = [];
    const failed: { address: string; why: string }[] = [];
    for (const address of list) {
      try {
        const id = await inviteToCompany(company.id, address, inviteRole);
        sent.push({ address, mail: id ? await emailCompanyInvite(id, myName(user)) : "failed" });
      } catch (error) {
        failed.push({ address, why: failureWords(`Could not invite ${address}`, error) });
      }
    }
    setBusy(false);
    if (sent.length) say(inviteEmailSummary(sent));
    // What did not go stays typed, and says which one it was.
    setEmails(failed.map((one) => one.address).join(", "));
    if (failed.length) fail(failed.map((one) => (list.length > 1 ? `${one.address}: ${one.why}` : one.why)).join(" "));
    await reload();
  };
  const emailAgain = async (invite: CompanyInvite) => {
    setBusy(true);
    fail("");
    const how = await emailCompanyInvite(invite.id, myName(user));
    setBusy(false);
    if (how === "sent") say(`Emailed ${invite.email} again.`);
    else if (how === "needs-plan") fail("Invite emails need Pro or a paid company plan.");
    else if (how === "recent") fail(`We emailed ${invite.email} a few minutes ago. You can email them again 10 minutes after the last one.`);
    else fail(`Could not email ${invite.email} right now. Try again in a minute.`);
  };
  const changeRole = async (one: CompanyMember, role: CompanyRole) => {
    if (role === "owner" && !(await ask({ title: "Make an owner?", message: `${one.email} will be able to change anyone’s role, remove anyone and delete the company.`, confirmLabel: "Make owner" }))) return;
    await run(() => setCompanyRole(company.id, one.user_id, role));
  };
  return (
    <Part
      title={settingLabel("company-people", "walkthru")} data-setting="company-people"
      action={<span className="kvset-state">{`${company.member_count} of ${company.seat_limit} seats`}{invites.length ? `, ${invites.length} invited` : ""}</span>}
    >
      {admin ? (
        <form className="kvset-form" onSubmit={(event) => void sendInvites(event)}>
          <label className="kvset-field">Invite by email
            <input className="kvset-input" value={emails} placeholder="name@company.com, another@company.com" onChange={(event) => setEmails(event.target.value)} disabled={busy || seatsLeft === 0} />
          </label>
          <div className="kvset-buttons">
            <Pick label="Role for new people" value={inviteRole} options={INVITE_ROLES} onChange={setInviteRole} disabled={busy} width={110} />
            <Button type="submit" kind="accent" disabled={busy || seatsLeft === 0 || !addressesIn(emails).length}>Invite</Button>
          </div>
          {seatsLeft === 0 ? <p className="kvset-line !m-0">All seats are taken. Remove someone, or an owner adds seats above.</p> : null}
        </form>
      ) : null}
      {members.map((one) => {
        const me = one.user_id === user.id;
        // Owners change anyone; admins move people between admin and member.
        const mayChange = admin && !me && (owner || one.role !== "owner");
        return [
          <Row
            key={one.user_id} service wide={mayChange} logo={<Face>{(personName(one) || "?").slice(0, 1).toUpperCase()}</Face>} name={`${personName(one)}${me ? " (you)" : ""}`}
            line={[one.full_name ? one.email : "", one.last_sign_in_at ? `Last signed in ${day(one.last_sign_in_at)}` : "Never signed in", formatBytesShort(one.storage_bytes)].filter(Boolean).join(" · ")}
          >
            {mayChange ? <Pick label={`Role for ${one.email}`} value={one.role} options={owner ? ROLE_OPTIONS : INVITE_ROLES} onChange={(role) => void changeRole(one, role)} disabled={busy} width={100} />
              : <span className="kvset-state">{roleLabel(one.role)}</span>}
            {mayChange && removing !== one.user_id ? <Button disabled={busy} aria-label={`Remove ${one.email}`} onClick={() => { setHandoff(user.id); setRemoving(one.user_id); }}>Remove</Button> : null}
          </Row>,
          removing === one.user_id ? (
            <div key="remove" className="kvset-form">
              <p className="kvset-line !m-0">Take {personName(one)} out of {company.name}? They keep their own account and projects.</p>
              <label className="settings-company-check">
                <input type="checkbox" checked={Boolean(handoff)} onChange={(event) => setHandoff(event.target.checked ? user.id : null)} />
                Give an admin edit access to the projects they made while in the company
              </label>
              {handoff && admins.length > 1 ? (
                <Pick
                  label="Who gets their projects" value={handoff} onChange={setHandoff} disabled={busy} width={220}
                  options={admins.filter((other) => other.user_id !== one.user_id).map((other) => ({ value: other.user_id, label: personName(other) }))}
                />
              ) : null}
              <div className="kvset-buttons">
                <Button
                  kind="danger" disabled={busy}
                  onClick={() => void run(async () => {
                    const handed = await removeFromCompany(company.id, one.user_id, handoff);
                    setRemoving("");
                    say(`Removed ${one.email}.${handed ? ` ${handed} project${handed === 1 ? "" : "s"} handed over.` : ""}`);
                  })}
                >
                  Remove
                </Button>
                <Button disabled={busy} onClick={() => setRemoving("")}>Cancel</Button>
              </div>
            </div>
          ) : null,
        ];
      })}
      {invites.map((one) => (
        <Row key={one.id} service wide={admin} logo={<Face>@</Face>} name={one.email} line={`Invited as ${roleLabel(one.role).toLowerCase()} · sent ${day(one.created_at)} · ends ${day(one.expires_at)}`}>
          {admin ? (
            <>
              <Button disabled={busy} aria-label={`Email ${one.email} again`} onClick={() => void emailAgain(one)}>Email again</Button>
              <Button disabled={busy} aria-label={`Cancel the invite for ${one.email}`} onClick={() => void run(() => cancelCompanyInvite(one.id), `Invite for ${one.email} canceled.`)}>Cancel</Button>
            </>
          ) : null}
        </Row>
      ))}
    </Part>
  );
}

/* ---------- Activity ---------- */
function Activity({ company, members, version }: { company: Company; members: CompanyMember[]; version: number }) {
  const { fail } = useSettings();
  const [rows, setRows] = useState<CompanyActivity[]>([]);
  const [kind, setKind] = useState<ActivityKind>("all");
  const [actor, setActor] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [note, setNote] = useState("");
  // The latest read: a slow answer to an earlier pick must not land over it.
  const asked = useRef(0);

  const load = useCallback(async (beforeId: number | null = null) => {
    const mine = ++asked.current;
    setLoading(true);
    setFailed(false);
    try {
      const page = await listCompanyActivity(company.id, { beforeId, actorId: actor || null, kind });
      if (mine !== asked.current) return;
      setRows((was) => (beforeId ? [...was, ...page] : page));
      setMore(page.length === ACTIVITY_PAGE_SIZE);
    } catch (error) {
      if (mine !== asked.current) return;
      if (beforeId) fail(failureWords("Could not load the activity log", error));
      else {
        setRows([]);
        setFailed(true);
      }
    }
    setLoading(false);
  }, [company.id, actor, kind, fail]);
  // `version` moves on every change made on this page, so the log shows it.
  useEffect(() => { queueMicrotask(() => void load()); }, [load, version]);
  useTryAgainWhenBack(failed && !loading, () => void load());

  const download = async () => {
    setNote("Getting the whole log…");
    try {
      const all: CompanyActivity[] = [];
      while (all.length < CSV_MAX_ROWS) {
        const page = await listCompanyActivity(company.id, { beforeId: all.at(-1)?.id ?? null, actorId: actor || null, kind, limit: 1000 });
        all.push(...page);
        if (page.length < 1000) break;
      }
      await saveBlob(new Blob([`\ufeff${activityToCsv(all)}`], { type: "text/csv" }), `${companyFileSlug(company.name)}-activity-${localDay()}.csv`);
      setNote(`Downloaded ${all.length} ${all.length === 1 ? "row" : "rows"}.`);
    } catch (error) {
      setNote("");
      fail(failureWords("Could not download the log.", error));
    }
  };
  const people = useMemo(() => [{ value: "", label: "Everyone" }, ...members.map((one) => ({ value: one.user_id, label: personName(one) }))], [members]);
  return (
    <Part title={settingLabel("company-activity", "walkthru")} data-setting="company-activity">
      <div className="kvset-form">
        <p className="kvset-line !m-0">Who made, shared, moved, marked up or deleted what. Only owners and admins see it, and nobody can edit it.</p>
        <div className="settings-company-chips" role="group" aria-label="What to show">
          {ACTIVITY_KINDS.map((one) => <button key={one.id} type="button" data-plain-states="" aria-pressed={kind === one.id} onClick={() => setKind(one.id)}>{one.label}</button>)}
        </div>
        <div className="kvset-buttons items-center">
          <Pick label="Person" value={actor} options={people} onChange={setActor} width={180} />
          <Button onClick={() => void download()} disabled={!rows.length}>Download CSV</Button>
          <span className="kvset-state" role="status">{note}</span>
        </div>
      </div>
      {rows.length ? (
        <ul className="settings-company-log" aria-label="Activity">
          {rows.map((row) => <li key={row.id}><span>{activitySentence(row)}</span><time dateTime={row.created_at}>{when(row.created_at)}</time></li>)}
        </ul>
      ) : loading ? <Waiting rows={3} />
        : failed ? <Failed onRetry={() => void load()}>The activity log didn’t load.</Failed>
          : kind !== "all" || actor ? <Row name="Nothing matches what you picked."><Button onClick={() => { setKind("all"); setActor(""); }}>Show all</Button></Row>
            : <Empty>Nothing here yet.</Empty>}
      {more ? <div className="kvset-form"><div className="kvset-buttons"><Button busy={loading} doing="Loading…" disabled={loading} onClick={() => void load(rows.at(-1)?.id ?? null)}>Show older</Button></div></div> : null}
    </Part>
  );
}

/* ---------- The way out ---------- */
function Leave({ company, owner, paid, last, reload }: { company: Company; owner: boolean; paid: boolean; last: boolean; reload: () => Promise<void> }) {
  const { ask } = useSettings();
  const { busy, run } = useChange(reload);
  const leave = async () => {
    if (!(await ask({ title: `Leave ${company.name}?`, message: "You go back to the plan on your own account. An admin can invite you again.", confirmLabel: "Leave company", danger: true }))) return;
    await run(() => leaveCompany(company.id), `You left ${company.name}.`);
  };
  const remove = async () => {
    if (!(await ask({ title: `Delete ${company.name}?`, message: "The people list, invites and activity log are deleted. Everyone keeps their own account and projects.", confirmLabel: "Delete company", danger: true }))) return;
    await run(() => deleteCompany(company.id), "Company deleted.");
  };
  return (
    <Part danger data-setting="company-leave">
      {owner && last ? null : <Row name="Leave this company" line="Your projects and documents stay yours."><Button kind="danger" disabled={busy} aria-label="Leave company" onClick={() => void leave()}>Leave</Button></Row>}
      {owner ? (
        <Row name="Delete this company" line={paid ? "Cancel the company plan first." : "Everyone keeps their own account, projects and documents."}>
          <Button kind="danger" disabled={busy || paid} aria-label="Delete company" onClick={() => void remove()}>Delete</Button>
        </Row>
      ) : null}
    </Part>
  );
}
