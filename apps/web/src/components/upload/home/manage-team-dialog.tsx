"use client";

import { useEffect, useState } from "react";
import { DIALOG_CARD, DIALOG_FOOT, buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { accountFace } from "@/lib/account-face";
import { webReleaseChannel } from "@/lib/release-channel";
import { surveyAppUrl } from "@/lib/suite-apps";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { createClient } from "@/utils/supabase/client";
import { readProjectPeople, type ProjectPerson } from "./project-people";

type ProjectMember = { id: string; user_id: string | null; email: string | null; role: string; name?: string | null };

/** Members with the names Survey shows, in name order (#1083). */
function namedMembers(rows: ProjectMember[], people: ProjectPerson[]): ProjectMember[] {
  const byUser = new Map(people.map((person) => [person.user_id, person]));
  const shown = (member: ProjectMember) => member.name || member.email || "";
  return rows.map((row) => {
    const person = row.user_id ? byUser.get(row.user_id) : undefined;
    const email = row.email || person?.email || null;
    const name = person?.name?.trim() || null;
    return { ...row, email, name: name === email ? null : name };
  }).sort((a, b) => shown(a).localeCompare(shown(b)));
}

const GRID = "grid grid-cols-[30px_minmax(0,1fr)_103px] items-center gap-[14px]";

/** Survey's team list (ManageTeamModal .access-list): a face, the name over
 * the email, and the role. */
export function ProjectMembers({ projectId, onCount }: { projectId: string; onCount?: (count: number) => void }) {
  const [result, setResult] = useState<{ rows: ProjectMember[] } | { error: true } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const [{ data, error }, names] = await Promise.all([
          createClient().schema("public").from("project_collaborators")
            .select("id,user_id,email,role").eq("project_id", projectId).eq("status", "active").order("email").abortSignal(abort.signal),
          readProjectPeople(projectId, abort.signal),
        ]);
        if (error) throw error;
        if (abort.signal.aborted) return;
        const rows = namedMembers(data ?? [], names);
        setResult({ rows });
        onCount?.(rows.length);
      } catch {
        if (!abort.signal.aborted) setResult({ error: true });
      }
    }
    void load();
    return () => abort.abort();
  }, [projectId, onCount]);

  const note = "px-2.5 py-[18px] text-[12px] text-[var(--ink-muted)]";
  if (!result) return <p className={note} role="status">Loading team…</p>;
  if ("error" in result) return <p className={note} role="alert">Could not load project members.</p>;
  if (!result.rows.length) return <p className={note}>No members listed.</p>;
  return <ul className="flex flex-col gap-0.5" aria-label="Project members">
    {result.rows.map((member) => {
      const name = member.name || member.email || "Project member";
      const face = accountFace({ id: member.user_id, displayName: member.name ?? null, email: member.email });
      return (
        <li key={member.id} className={`${GRID} min-h-[50px] rounded-[6px] px-2.5 py-2`}>
          <span
            aria-hidden="true"
            data-member-face=""
            className="grid h-[30px] w-[30px] place-items-center rounded-full text-[11px] font-semibold"
            style={{ background: face.fill, color: face.ink }}
          >{face.initials}</span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold leading-[1.4]">{name}</span>
            {member.name && member.email ? <span className="mt-0.5 block truncate text-[11px] leading-[1.4] text-[var(--ink-muted)]">{member.email}</span> : null}
          </span>
          <span className="truncate text-[12px] capitalize text-[var(--ink-soft)]">{member.role}</span>
        </li>
      );
    })}
  </ul>;
}

/**
 * Survey's Manage team dialog (ManageTeamModal), over the page, so the list
 * under it never moves down. Walkthru reads the team; inviting people and
 * changing roles is Survey's.
 */
export function ManageTeamDialog({ project, onClose }: { project: ProjectEntry; onClose: () => void }) {
  const [count, setCount] = useState<number | null>(null);
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <DialogScrim
      onClose={onClose}
      className="z-[120]"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-team-title"
        data-testid="manage-team-dialog"
        className={`${DIALOG_CARD} flex max-h-[calc(100dvh-32px)] max-w-[560px] flex-col`}
      >
        <div className="flex items-center gap-3 border-b border-[var(--rule)] px-[18px] pb-[14px] pt-4 phone:flex-wrap">
          <span aria-hidden="true" className="h-[30px] w-[3px] flex-none rounded-[2px] bg-[var(--accent)]" />
          <div className="min-w-0 flex-1 leading-[1.4]">
            <p className="text-[11px] font-semibold text-[var(--ink-muted)]">Manage team</p>
            <h2 id="manage-team-title" className="mt-1 truncate text-[17px] font-bold tracking-[-0.015em]">{project.name}</h2>
          </div>
          <button type="button" className={buttonClass("ghost")} onClick={() => {
            const url = new URL(`/survey-projects/${project.id}`, window.location.origin);
            void navigator.clipboard.writeText(url.href).then(() => setCopied("done"), () => setCopied("failed"));
          }}>
            <span aria-live="polite">{copied === "done" ? "Link copied" : copied === "failed" ? "Could not copy link" : "Copy project link"}</span>
          </button>
          <a className={buttonClass("primary")} href={`${surveyAppUrl(webReleaseChannel())}/?project=${encodeURIComponent(project.id)}`}>Manage in Survey</a>
        </div>
        <div className={`${GRID} border-b border-[var(--rule)] px-[18px] pb-1.5 pt-2 text-[11px] font-semibold leading-[1.4] text-[var(--ink-muted)]`}>
          <span />
          <span>Users</span>
          <span>Role</span>
        </div>
        <div className="min-h-[172px] flex-1 overflow-y-auto px-2 pb-3 pt-1.5">
          <ProjectMembers key={project.id} projectId={project.id} onCount={setCount} />
        </div>
        <div className={`${DIALOG_FOOT} justify-between!`}>
          <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
            {count === null ? "" : `${count} member${count === 1 ? "" : "s"}`}
          </span>
          <button type="button" className={buttonClass("ghost")} onClick={onClose}>Done</button>
        </div>
      </div>
    </DialogScrim>
  );
}
