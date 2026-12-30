"use client";

import { TryAgainButton } from "@/components/try-again-button";
import { useEffect, useMemo, useRef, useState } from "react";
import { DIALOG_INPUT, buttonClass } from "@/components/dialog-look";
import { SkeletonBlock } from "@/components/skeleton/skeleton";
import { Spinner } from "@/components/spinner";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import {
  ACCESS_COMPANY, ACCESS_PRIVATE, COMPANY_ROLES, DESCRIPTION_MAX, NAME_MAX, ROLE_GUIDE, accessOf, accessSummary,
  settingsChanges, settingsProblem, type SettingsDraft, type ProjectSettingsRow,
} from "@/vendor/survey-home/projectAccess/projectAccess.js";
import { HomeDialog } from "./home-dialog";
import { HomeIcon } from "./home-icons";
import { loadMyCompany, readProjectSettings, saveProjectSettings } from "./project-data";
import { signPaths, signedUrl } from "./project-photos-data";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

const FIELD_NAME = "text-[12px] font-semibold text-[var(--ink-soft)]";
const COVER_BUTTON =
  "touch-hit relative grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-full border border-[var(--edge)] bg-[var(--paper-deep)] text-[var(--ink)] hover:bg-[var(--hover-ground)] active:bg-[var(--pressed-ground)] phone:h-11 phone:w-11";

function RoleGuideDialog({ onClose }: { onClose: () => void }) {
  const cell = (can: boolean) => (
    <td className="px-1.5 py-[7px] text-center">
      {can
        ? <span role="img" aria-label="Yes" className="inline-flex"><HomeIcon name="check" size={13} /></span>
        : <span role="img" aria-label="No" className="text-[var(--ink-muted)]">–</span>}
    </td>
  );
  return (
    <HomeDialog title="What can each role do?" width={560} layer="z-[130]" onClose={onClose}
      footer={<button type="button" className={buttonClass("primary")} onClick={onClose}>Done</button>}>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-[var(--rule)] text-[var(--ink-soft)]">
            <td />
            {["Owner", "Editor", "Viewer"].map((role) => <th key={role} scope="col" className="px-1.5 py-[7px] font-semibold">{role}</th>)}
          </tr>
        </thead>
        <tbody>
          {ROLE_GUIDE.map((row) => (
            <tr key={row.can} className="border-b border-[var(--rule)]">
              <th scope="row" className="px-1.5 py-[7px] text-left font-normal">{row.can}</th>
              {cell(row.owner)}{cell(row.editor)}{cell(row.viewer)}
            </tr>
          ))}
        </tbody>
      </table>
    </HomeDialog>
  );
}

/**
 * Survey's Project settings (ProjectSettings.jsx): the cover, the name, the
 * description and who can open the project. An editor changes the first
 * three, the project's owner all of it, a viewer reads.
 */
export function ProjectSettingsDialog({ project, onClose, onSaved }: {
  project: ProjectEntry;
  onClose: () => void;
  onSaved: (name: string) => void;
}) {
  const [row, setRow] = useState<ProjectSettingsRow | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [company, setCompany] = useState<{ name: string } | null | undefined>(undefined);
  const [draft, setDraft] = useState<SettingsDraft>({
    name: project.name, description: "", access: ACCESS_PRIVATE, role: "viewer", coverFile: null, removeCover: false,
  });
  const [cover, setCover] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [guide, setGuide] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    readProjectSettings(project.id).then(async (found) => {
      if (!live) return;
      const { kind, role } = accessOf(found);
      setRow(found);
      setFailure(null);
      setDraft({ name: found.name, description: found.description ?? "", access: kind, role, coverFile: null, removeCover: false });
      if (!found.cover_path) return;
      await signPaths([found.cover_path]);
      if (live) setCover(signedUrl(found.cover_path));
    }).catch((reason: unknown) => { if (live) setFailure(reason ?? new Error("no answer")); });
    void loadMyCompany().then((found) => { if (live) setCompany(found); });
    return () => { live = false; };
  }, [project.id, attempt]);
  const local = useMemo(() => (draft.coverFile ? URL.createObjectURL(draft.coverFile) : null), [draft.coverFile]);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);

  const canEdit = row !== null && project.role !== "viewer";
  const isOwner = row !== null && project.role === "owner";
  const hasCover = Boolean(draft.coverFile) || (!draft.removeCover && Boolean(row?.cover_path));
  const picture = local ?? (draft.removeCover ? null : cover);
  const problem = settingsProblem(draft);
  const set = (patch: Partial<SettingsDraft>) => {
    setError("");
    setDraft((now) => ({ ...now, ...patch }));
  };
  const noCompany = company === null && draft.access !== ACCESS_COMPANY;

  async function save() {
    if (!row || busy || !canEdit) return;
    if (problem) return setError(problem);
    const changes = settingsChanges(row, draft);
    if (!isOwner) delete changes.access;
    if (!Object.keys(changes).length) return onClose();
    setBusy(true);
    setError("");
    try {
      await saveProjectSettings(row, changes);
      onSaved(changes.name ?? row.name);
      onClose();
    } catch (reason) {
      setBusy(false);
      setError(failureWords("Could not save that change", reason));
    }
  }

  const access = (kind: SettingsDraft["access"], title: string, note: string, off = false) => (
    <button
      type="button"
      role="radio"
      aria-checked={draft.access === kind}
      disabled={!isOwner || off}
      onClick={() => set({ access: kind })}
      className={`flex w-full items-start gap-2.5 rounded-[8px] border px-3 py-2.5 text-left enabled:cursor-pointer disabled:cursor-not-allowed ${
        draft.access === kind ? "border-[var(--edge)] bg-[var(--bg-elev-3)]" : "border-[var(--rule)] enabled:hover:bg-[var(--bg-elev-2)] disabled:opacity-60"}`}
    >
      <span aria-hidden="true" className="mt-0.5 grid h-3.5 w-3.5 flex-none place-items-center rounded-full border-[1.5px] border-[var(--edge)]">
        {draft.access === kind ? <span className="h-[7px] w-[7px] rounded-full bg-[var(--ink)]" /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold [overflow-wrap:anywhere]">{title}</span>
        <span className="mt-0.5 block text-[12px] text-[var(--ink-muted)]">{note}</span>
      </span>
    </button>
  );

  return (
    <>
      <HomeDialog
        title="Project settings"
        width={520}
        busy={busy}
        onClose={onClose}
        onSubmit={() => void save()}
        testId="project-settings-dialog"
        footer={(
          <>
            <button type="button" className={buttonClass("ghost")} disabled={busy} onClick={onClose}>{project.role === "viewer" ? "Close" : "Cancel"}</button>
            {project.role === "viewer" ? null : (
              <button type="submit" className={buttonClass("primary")} disabled={busy || !row || Boolean(problem)} aria-busy={busy || undefined}>
                <BusyLabel busy={busy} doing="Saving…">Save</BusyLabel>
              </button>
            )}
          </>
        )}
      >
        {failure && !row ? (
          <div role="alert" className="flex min-h-[172px] flex-col items-center justify-center gap-2.5 text-center text-[12px] text-[var(--ink-muted)]">
            <p>{failureWords("Could not load the project settings", failure)}</p>
            <TryAgainButton className={buttonClass("ghost")} onAgain={() => { setFailure(null); setAttempt((value) => value + 1); }} />
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-[13px]" aria-busy={!row || undefined}>
            <div className="relative flex h-32 flex-none items-center justify-center overflow-hidden rounded-[8px] border border-[var(--rule)] bg-[var(--paper-deep)]">
              {!row ? <SkeletonBlock w="100%" h={128} /> : hasCover ? (
                <>
                  {picture ? <img src={picture} alt="" className="h-full w-full object-cover" /> : null}
                  {canEdit ? (
                    <span className="absolute right-2 top-2 flex gap-1.5">
                      <button type="button" className={COVER_BUTTON} aria-label="Change cover picture" data-tip="Change cover picture" data-tip-side="below" onClick={() => file.current?.click()}><HomeIcon name="edit" size={14} /></button>
                      <button type="button" className={COVER_BUTTON} aria-label="Remove cover picture" data-tip="Remove cover picture" data-tip-side="below" onClick={() => set({ coverFile: null, removeCover: true })}><HomeIcon name="trash" size={14} /></button>
                    </span>
                  ) : null}
                </>
              ) : canEdit ? (
                <button type="button" className={buttonClass("ghost")} onClick={() => file.current?.click()}><HomeIcon name="image" size={14} />Add cover picture</button>
              ) : <span className="flex items-center gap-2 text-[12px] text-[var(--ink-muted)]"><HomeIcon name="image" size={18} />No cover picture</span>}
              <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Cover picture" onChange={(event) => {
                const picked = event.target.files?.[0];
                event.target.value = "";
                if (picked) set({ coverFile: picked, removeCover: false });
              }} />
            </div>
            <label className="flex flex-col gap-1.5">
              <span className={FIELD_NAME}>Project name</span>
              <input className={DIALOG_INPUT} value={draft.name} maxLength={NAME_MAX} disabled={!canEdit || busy} onChange={(event) => set({ name: event.target.value })} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={FIELD_NAME}>Description</span>
              <textarea rows={3} className={`${DIALOG_INPUT} h-auto! min-h-16 resize-y py-2 leading-[1.4]`} value={draft.description} maxLength={DESCRIPTION_MAX}
                disabled={!canEdit || busy} placeholder={canEdit ? "What is this project for?" : ""} onChange={(event) => set({ description: event.target.value })} />
            </label>
            <div className="flex flex-col gap-2">
              <p id="project-access-title" className={FIELD_NAME}>Who can open this project</p>
              <div role="radiogroup" aria-labelledby="project-access-title" className="flex flex-col gap-1.5">
                {access(ACCESS_PRIVATE, "Private", "Only people you invite")}
                {access(ACCESS_COMPANY, company?.name ? `Everyone in ${company.name}` : "Everyone in my company",
                  noCompany ? "Join or start a company in Account to use this" : "New company members get in too", noCompany || company === undefined)}
              </div>
              {draft.access === ACCESS_COMPANY ? (
                <div role="radiogroup" aria-label="Company role" className="flex flex-wrap items-center gap-1.5 pl-0.5 text-[12px] text-[var(--ink-soft)]">
                  <span>They join as</span>
                  {COMPANY_ROLES.map(({ value, label }) => (
                    <button key={value} type="button" role="radio" aria-checked={draft.role === value} disabled={!isOwner}
                      className={`h-[26px] rounded-full border px-3 text-[12px] font-semibold enabled:cursor-pointer disabled:cursor-not-allowed ${
                        draft.role === value ? "border-[var(--edge)] bg-[var(--bg-elev-3)] text-[var(--ink)]" : "border-[var(--rule)] enabled:hover:bg-[var(--bg-elev-2)]"}`}
                      onClick={() => set({ role: value })}>{label}</button>
                  ))}
                </div>
              ) : null}
              {row && !isOwner ? <p className="text-[12px] text-[var(--ink-muted)]">{accessSummary(row, company?.name)} Only the owner can change this.</p> : null}
            </div>
            <button type="button" className="cursor-pointer self-start rounded-[4px] py-0.5 text-[12px] text-[var(--ink-soft)] underline underline-offset-2 hover:text-[var(--ink)]" onClick={() => setGuide(true)}>What can each role do?</button>
            {error ? <p role="alert" className="text-[12px] leading-[1.45] text-[var(--danger-text)]">{error}</p> : null}
          </div>
        )}
      </HomeDialog>
      {guide ? <RoleGuideDialog onClose={() => setGuide(false)} /> : null}
    </>
  );
}
