"use client";

import { useEffect, useRef, useState } from "react";
import { DIALOG_FOOT, buttonClass } from "@/components/dialog-look";
import { Spinner } from "@/components/spinner";
import { ValueSelect } from "@/components/ui/value-select";
import { ownEmail } from "@/lib/own-account";
import { PLANS_HREF, purchaseUiHidden } from "@/lib/purchase-ui";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import {
  badInviteEmailsText, mergeRetryResult, ownInviteEmailText, splitInviteEmails, summarizeInviteSend, type InviteEntry, type InviteSendItem,
} from "@/vendor/survey-home/home/inviteSendSummary.js";
import { csvRoleSummary, INVITE_CSV_EXAMPLE, INVITE_NOTE_MAX, parseInviteCsv, type InviteCsvRow } from "@/vendor/survey-home/teamPlus/teamCsv.js";
import { saveBlob } from "@/components/viewer/export-download";
import { FIELD, LABEL } from "./home-control-classes";
import { HomeIcon } from "./home-icons";
import { TeamDialogCard } from "./team-dialog-card";
import {
  createProjectInvite, inviteUrl, resendProjectInvite, type InviteContext, type ProjectInvite, type TeamRole,
} from "./project-invites";
import { roleWord } from "./project-team";

const ROLES: { value: TeamRole; label: string }[] = (["viewer", "editor", "owner"] as const).map((value) => ({ value, label: roleWord(value) }));
const freeNote = (role: TeamRole) => (role === "viewer" ? "" : " Free recipients enter as Viewer until they upgrade.");
const NOTE = "mt-2 text-[11px] leading-[1.4] text-[var(--ink-muted)]";
const TEXT_LINK = "cursor-pointer rounded-[4px] text-[12px] text-[var(--ink-muted)] underline underline-offset-2 hover:text-[var(--ink)]";
const BOX = "rounded-[6px] border px-2.5 py-2 text-[12px] leading-[1.45]";
const TONE = {
  success: "border-[var(--rule)] bg-[var(--bg-elev-2)]",
  warning: "border-[var(--warn)] bg-[var(--bg-elev-2)]",
  danger: "border-[var(--danger-text)] bg-[var(--bg-elev-2)]",
} as const;

/** Survey's Invite User box (ManageTeamModal InviteModal): a link anyone can
 * join with, or an email to each address, typed or from a CSV file. */
export function ProjectInviteDialog({ context, canInvite, onChanged, onClose }: {
  context: InviteContext;
  /** False on the Free plan, as Survey. */
  canInvite: boolean;
  /** An invite was made or sent again. */
  onChanged: () => void;
  onClose: () => void;
}) {
  const [emails, setEmails] = useState("");
  const [linkRole, setLinkRole] = useState<TeamRole>("viewer");
  const [emailRole, setEmailRole] = useState<TeamRole>("editor");
  const [note, setNote] = useState("");
  const [csv, setCsv] = useState<{ name: string; rows: InviteCsvRow[]; problems: string[] } | null>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"link" | "send" | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [said, setSaid] = useState<{ error?: string; done?: string } | null>(null);
  const [link, setLink] = useState<ProjectInvite | null>(null);
  const [unsent, setUnsent] = useState<InviteEntry[] | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const blocked = canInvite ? null
    : `Free plan accounts cannot create invite links.${purchaseUiHidden() ? "" : " Upgrade to Pro or higher to share."}`;

  async function copyLink() {
    if (blocked || busy) return;
    setSaid(null);
    setBusy("link");
    const made = await createProjectInvite(context, linkRole, null);
    if (!open.current) return;
    setBusy(null);
    if (!made.success || !made.invite) return setSaid({ error: made.error || "Could not create invite link." });
    setLink(made.invite);
    onChanged();
    try {
      await navigator.clipboard.writeText(inviteUrl(made.invite));
      setCopied("link");
      setSaid({ done: `Link copied. The first person to open it joins as ${roleWord(linkRole)}.` });
    } catch {
      setSaid({ error: "Invite link created, but Walkthru could not copy it. Select the link and copy it yourself." });
    }
  }

  function showOutcome(entries: InviteEntry[]) {
    // A file's people can have different roles, so no one role is named.
    const summary = summarizeInviteSend(entries, { roleLabel: csv ? "" : roleWord(emailRole) });
    if (summary.tone === "success") {
      setUnsent(null);
      setSaid({ done: summary.message });
      setEmails("");
    } else setUnsent(entries);
  }

  async function send() {
    if (blocked || busy) return;
    const typed = splitInviteEmails(emails);
    if (typed.bad.length) return setSaid({ error: badInviteEmailsText(typed.bad) });
    // The file's people and the typed ones go out together.
    const fromFile = (csv?.rows ?? []).map(({ email, role }) => ({ email, role: role.toLowerCase() as TeamRole }));
    const people = [...fromFile, ...typed.emails.filter((email) => !fromFile.some((row) => row.email === email)).map((email) => ({ email, role: emailRole }))];
    if (!people.length) return setSaid({ error: "Enter at least one valid email." });
    setSaid(null);
    setUnsent(null);
    setBusy("send");
    const own = ownInviteEmailText(people.map(({ email }) => email), await ownEmail());
    if (own) {
      setBusy(null);
      return setSaid({ error: own });
    }
    const results = await Promise.all(people.map(({ email, role }) => createProjectInvite(context, role, email, note.trim())));
    if (!open.current) return;
    setBusy(null);
    showOutcome(people.map(({ email }, at) => ({ email, result: results[at] })));
    if (csv && results.every(({ success }) => success)) setCsv(null);
    onChanged();
  }

  async function readCsv(file: File) {
    setSaid(null);
    let text: string;
    try {
      // Excel's "Unicode Text" says at its start that each letter takes two bytes.
      const bytes = new Uint8Array(await file.arrayBuffer());
      text = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : "utf-8").decode(bytes);
    } catch {
      return setSaid({ error: "That file could not be read." });
    }
    const read = parseInviteCsv(text, { fallbackRole: roleWord(emailRole) });
    setCsv(read.rows.length ? { name: file.name, ...read } : null);
    if (!read.rows.length) setSaid({ error: read.problems[0] ?? "No email addresses in that file." });
  }

  async function retry() {
    if (!unsent || busy) return;
    const again = new Set(summarizeInviteSend(unsent).items.filter((item) => item.canRetry).map((item) => item.email));
    setSaid(null);
    setBusy("send");
    const next = await Promise.all(unsent.map(async (entry) => again.has(entry.email) && entry.result.invite
      ? mergeRetryResult(entry, await resendProjectInvite(entry.result.invite.id, context)) : entry));
    if (!open.current) return;
    setBusy(null);
    showOutcome(next);
    onChanged();
  }

  function copyUnsent(item: InviteSendItem) {
    if (!item.invite) return;
    void navigator.clipboard.writeText(inviteUrl(item.invite)).then(
      () => { setSaid(null); setCopied(item.email); },
      () => setSaid({ error: "Walkthru could not copy the invite link. Try again." }),
    );
  }

  // With a file, the button counts everyone the press invites.
  const sendCount = new Set([...(csv?.rows ?? []).map(({ email }) => email), ...splitInviteEmails(emails).emails]).size;
  const summary = unsent && !blocked ? summarizeInviteSend(unsent, { roleLabel: csv ? "" : roleWord(emailRole) }) : null;
  const copyButton = (item: InviteSendItem) => item.canCopyLink && item.invite ? (
    <button type="button" className={buttonClass("ghost")} disabled={Boolean(busy)} onClick={() => copyUnsent(item)}>
      {copied === item.email ? "Copied" : "Copy link"}
    </button>
  ) : null;

  return (
    <TeamDialogCard label="Invite User" name={context.projectName} width={440} layer="z-[130]" busy={Boolean(busy)} close onClose={onClose} testId="project-invite-dialog">
      <div className="flex min-h-0 flex-col gap-[18px] overflow-y-auto px-[18px] py-4">
        <section>
          <h3 className={`mb-2 ${LABEL}`}>Share link</h3>
          <div className="grid grid-cols-[minmax(0,1fr)_96px_82px] items-stretch gap-1.5">
            <div className={`flex min-h-[30px] min-w-0 items-center rounded-[6px] border border-[var(--rule)] bg-[var(--paper-deep)] px-[11px] text-[12px] ${link ? "select-all font-[var(--font-mono)] text-[var(--ink-soft)]" : "text-[var(--ink-muted)]"}`}>
              <span className="min-w-0 truncate" data-testid="invite-link">{link ? inviteUrl(link) : "No link yet"}</span>
            </div>
            <ValueSelect label="Link permission" value={linkRole} options={ROLES} onChange={setLinkRole} size="sm" />
            <button type="button" className={`${buttonClass("ghost")} h-auto!`} disabled={Boolean(busy || blocked)} aria-busy={busy === "link"} onClick={() => void copyLink()}>
              {busy === "link" ? <Spinner size={11} /> : copied === "link" ? "Copied" : "Copy link"}
            </button>
          </div>
          <p className={NOTE}>The first person to open this link joins as {roleWord(linkRole)}. Copy a new link for each person.{freeNote(linkRole)}</p>
        </section>
        <section>
          <h3 className={`mb-2 ${LABEL}`}>Invite by email</h3>
          <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-1.5">
            <textarea
              value={emails}
              rows={3}
              aria-label="Email addresses"
              placeholder="name@example.com, name@example.com"
              onChange={(event) => setEmails(event.target.value)}
              className={`min-h-[72px] w-full resize-y rounded-[6px] bg-[var(--paper-deep)] px-[11px] py-[9px] text-[13px] leading-[1.45] phone:text-[16px] ${FIELD}`}
            />
            <div className="min-w-0 self-start">
              <ValueSelect label="Email invite permission" value={emailRole} options={ROLES} onChange={setEmailRole} size="sm" />
            </div>
          </div>
          <p className={NOTE}>Separate addresses with commas. Each invitee gets an email with a link to join as {roleWord(emailRole)}.</p>
          <textarea
            value={note}
            rows={2}
            maxLength={INVITE_NOTE_MAX}
            aria-label="Note in the invite email"
            placeholder="Add a note to the email (optional)"
            onChange={(event) => setNote(event.target.value)}
            className={`mt-2.5 block w-full resize-y rounded-[6px] bg-[var(--paper-deep)] px-[11px] py-2 text-[13px] leading-[1.45] phone:text-[16px] ${FIELD}`}
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" className={buttonClass("ghost")} disabled={Boolean(busy)} onClick={() => csvInput.current?.click()}>
              <HomeIcon name="upload" size={12} />Invite from a CSV file
            </button>
            <button type="button" className={TEXT_LINK} onClick={() => saveBlob(new Blob([INVITE_CSV_EXAMPLE], { type: "text/csv" }), "invite-example.csv")}>Download an example</button>
            <input ref={csvInput} type="file" accept=".csv,text/csv,text/plain" hidden aria-label="CSV file of people to invite" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void readCsv(file);
            }} />
          </div>
          {csv ? (
            <div className="mt-2 text-[12px] leading-[1.45] text-[var(--ink-soft)]" data-testid="invite-csv">
              <span>{countLabel(csv.rows.length, "person", "people")} from {csv.name}: {csvRoleSummary(csv.rows)}. </span>
              <button type="button" className={TEXT_LINK} onClick={() => setCsv(null)}>Clear</button>
              {csv.problems.slice(0, 3).map((problem) => <p key={problem} className="text-[11px] text-[var(--ink-muted)]">{problem}</p>)}
              {csv.problems.length > 3 ? <p className="text-[11px] text-[var(--ink-muted)]">And {csv.problems.length - 3} more.</p> : null}
            </div>
          ) : null}
        </section>
        {blocked || said?.error ? (
          <p role="alert" className={`${BOX} ${TONE.danger}`}>
            {blocked ?? said?.error}
            {/* In a new tab, so what is typed here stays. */}
            {blocked && !purchaseUiHidden() ? <>{" "}<a href={PLANS_HREF} target="_blank" className="rounded-[4px] underline underline-offset-2">See plans</a></> : null}
          </p>
        ) : null}
        {summary?.tone ? (
          <div role="status" className={`flex flex-col gap-2 ${BOX} ${TONE[summary.tone]}`}>
            <p>{summary.message}</p>
            {summary.items.length > 1 ? summary.items.map((item) => (
              <div key={item.email} className="flex items-center gap-2.5">
                <span className="min-w-0 flex-1 text-[var(--ink-soft)] [overflow-wrap:anywhere]">{item.text}</span>
                {copyButton(item)}
              </div>
            )) : null}
            <div className="flex flex-wrap gap-2 empty:hidden">
              {summary.items.length === 1 ? copyButton(summary.items[0]) : null}
              {summary.items.some((item) => item.canRetry) ? (
                <button type="button" className={buttonClass("ghost")} disabled={Boolean(busy)} onClick={() => void retry()}>Try again</button>
              ) : null}
            </div>
          </div>
        ) : null}
        {said?.done ? <p role="status" className={`${BOX} ${TONE.success} text-[var(--ok)]`}>{said.done}</p> : null}
      </div>
      <div className={`${DIALOG_FOOT} shrink-0`}>
        <button type="button" className={buttonClass("ghost")} disabled={Boolean(busy)} onClick={onClose}>Cancel</button>
        <button type="button" className={buttonClass("primary")} disabled={Boolean(busy || blocked) || (!emails.trim() && !csv)} aria-busy={busy === "send"} onClick={() => void send()}>
          {busy === "send" ? <><Spinner size={11} />Sending invite…</> : csv ? `Send ${countLabel(sendCount, "invite")}` : `Send ${roleWord(emailRole)} invite`}
        </button>
      </div>
    </TeamDialogCard>
  );
}
