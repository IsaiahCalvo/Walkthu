"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { Spinner } from "@/components/spinner";
import { ValueSelect } from "@/components/ui/value-select";
import { createSuiteProject, linkProjectWalk, restoreSuiteProject } from "@/lib/suite/project-client";
import { PROJECT_NAME_MAX, type ProjectEntry, type ProjectList } from "@/lib/suite/project-types";
import { makeProjectJobFile } from "@/lib/suite/project-job-file";
import { serverReached } from "@/lib/server-watch";
import { openWaitingTab } from "@/lib/waiting-tab";
import { suiteTransferUrl, uploadSuiteTransfer } from "@/lib/suite/suite-transfer";
import { makeJobFile } from "./job-file-menu-item";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

export type SendTarget = "plot" | "survey";

const APP_NAMES: Record<SendTarget, string> = { plot: "Plot", survey: "Survey" };
const NEW_PROJECT = "new";
const NO_PROJECT = "none";
const WHAT = [
  { value: "document", label: "This document" },
  { value: "project", label: "The whole project" },
];
const LABEL = `${DIALOG_LABEL} mb-1.5 block`;

/**
 * Send to Plot or Send to Survey, the one Send window with the same words in
 * all three apps (Survey's SuiteSendDialog.jsx). A document goes on its own
 * ("No project"), into a project, or with its whole project. The Share menu
 * and Home's document menu both open it.
 */
export function SendToAppDialog({ walkthroughId, title, target, onClose, onLateNews }: {
  walkthroughId: string;
  title: string;
  target: SendTarget;
  onClose: () => void;
  /** Says how it ended when the window was closed while it was still sending. */
  onLateNews: (words: string, kind: "warning" | "error") => void;
}) {
  const app = APP_NAMES[target];
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [list, setList] = useState<"loading" | "ready" | "failed">("loading");
  const [projectId, setProjectId] = useState(NO_PROJECT);
  /** The project the document is in, when this person can edit it. */
  const [ownProject, setOwnProject] = useState("");
  /** Its project, when that one is in this person's Archive. */
  const [away, setAway] = useState<{ id: string; name: string } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [what, setWhat] = useState("document");
  const [newName, setNewName] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const [listError, setListError] = useState<unknown>(null);
  const [sent, setSent] = useState<{ warning: string; openUrl: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const shown = useRef(true);
  const picked = useRef(false);
  const pressedScrim = useRef(false);
  const asked = useRef(0);

  const loadProjects = useCallback(async () => {
    const ask = ++asked.current;
    const current = () => ask === asked.current;
    setList("loading");
    setProblem("");
    try {
      const found: ProjectEntry[] = [];
      // The server answers 50 at a time; the list shows them all.
      for (let offset: number | null = 0; offset !== null; ) {
        const response: Response = await fetch(`/api/suite/projects?${new URLSearchParams({
          walk: walkthroughId, offset: String(offset),
        })}`, { cache: "no-store" });
        if (!response.ok) throw Object.assign(new Error("projects"), { status: response.status });
        const page = await response.json() as ProjectList;
        if (!current()) return;
        found.push(...page.projects.filter(({ role }) => role === "editor" || role === "owner"));
        setProjects([...found]);
        if (offset === 0) setAway(page.archivedProject ?? null);
        // The project the walk is in already is the likely one.
        if (found.some(({ id }) => id === page.linkedProjectId)) {
          setOwnProject(page.linkedProjectId!);
          if (!picked.current) setProjectId(page.linkedProjectId!);
        }
        offset = page.nextOffset !== null && page.nextOffset > offset ? page.nextOffset : null;
      }
      setList("ready");
    } catch (error) {
      if (!current()) return;
      setListError(error);
      setList("failed");
    }
  }, [walkthroughId]);

  useEffect(() => {
    shown.current = true;
    void Promise.resolve().then(loadProjects);
    return () => {
      shown.current = false;
      asked.current += 1;
    };
  }, [loadProjects]);
  // The one question takes focus, not the X. Before paint, ahead of the
  // scrim's own first control.
  useLayoutEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-label="Project"]')?.focus({ preventScroll: true });
  }, []);
  // Send is off while it runs, which drops focus; it comes back to the button
  // that is the next step.
  const wasSending = useRef(false);
  useEffect(() => {
    if (wasSending.current && !sending && document.activeElement === document.body) {
      form.current?.querySelector<HTMLElement>("[data-next-step]")?.focus({ preventScroll: true });
    }
    wasSending.current = sending;
  }, [sending]);
  // Picking "New project…" is asking to type its name.
  useEffect(() => {
    if (projectId === NEW_PROJECT) nameField.current?.focus({ preventScroll: true });
  }, [projectId]);

  const whole = what === "project";
  const isNew = !whole && projectId === NEW_PROJECT;
  // Until the list says which project the document is in, "No project" is not
  // an answer yet.
  const ready = isNew ? Boolean(newName.trim()) : projectId !== NO_PROJECT || picked.current || list !== "loading";

  // The crew's work is in that project: back in use, the send updates it there.
  async function restore() {
    if (!away || restoring || sending) return;
    setRestoring(true);
    setProblem("");
    try {
      await restoreSuiteProject(away.id);
      picked.current = false;
      await loadProjects();
    } catch (error) {
      setProblem(failureWords("Could not restore the project.", error));
    } finally {
      setRestoring(false);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!ready || sending || restoring || sent) return;
    // With no connection nothing goes out, so no tab comes up only to go again.
    const tab = serverReached() ? openWaitingTab(app, `Sending to ${app}…`) : null;
    setSending(true);
    setProblem("");
    try {
      const { blob, warning } = whole
        ? await makeProjectJobFile(projects.find(({ id }) => id === ownProject)!, makeJobFile)
        : await makeJobFile(walkthroughId, title);
      let selectedId = whole ? ownProject : projectId === NO_PROJECT ? null : projectId;
      if (isNew) {
        const project = await createSuiteProject(newName);
        selectedId = project.id;
        setProjects((current) => [project, ...current]);
        setProjectId(project.id);
      }
      if (selectedId && !whole) await linkProjectWalk(selectedId, walkthroughId);
      const sentAs = whole ? projects.find(({ id }) => id === ownProject)!.name : title;
      const transfer = await uploadSuiteTransfer({
        projectId: selectedId, targetApp: target, title: sentAs.trim().slice(0, 200) || "Walkthrough",
        blob, sourceId: whole ? ownProject : walkthroughId,
      });
      const url = suiteTransferUrl(target, selectedId, transfer);
      const opened = Boolean(tab && !tab.closed);
      if (opened) tab!.location.href = url;
      if (!shown.current) {
        if (warning) onLateNews(warning, "warning");
      } else if (opened && !warning) onClose();
      else setSent({ warning, openUrl: opened ? "" : url });
    } catch (error) {
      tab?.close();
      const words = failureWords("Could not send the job file.", error);
      // Closed while it was sending: the refusal still has to be seen.
      if (shown.current) setProblem(words);
      else onLateNews(words, "error");
    } finally {
      setSending(false);
    }
  }

  return createPortal(
    <DialogScrim
      onClose={onClose}
      className="z-[1000]"
      onPointerDown={(event) => { pressedScrim.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        // A press on the dim closes it (#1082), but never throws typing or a
        // running send away.
        if (pressedScrim.current && event.target === event.currentTarget && !sending && !(isNew && newName)) onClose();
        pressedScrim.current = false;
      }}
    >
      <form
        ref={form}
        role="dialog"
        aria-modal="true"
        aria-labelledby="send-to-app-title"
        aria-busy={sending || undefined}
        className={`${DIALOG_CARD} max-w-[420px]`}
        onSubmit={(event) => void send(event)}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <h2 id="send-to-app-title" className={DIALOG_TITLE}>Send to {app}</h2>
            <p className={`${DIALOG_SUB} [overflow-wrap:anywhere]`}>{title}</p>
          </div>
          <DialogCloseButton onClick={onClose} />
        </div>
        <div className={DIALOG_BODY}>
          {sent ? (
            <div role="status" className="text-[13px] leading-[1.5] text-[var(--ink-soft)]">
              {sent.openUrl ? <p>Sent. Your browser stopped {app} from opening by itself.</p> : <p>Sent. {app} opened in a new tab.</p>}
              {sent.warning ? <p data-testid="send-to-app-warning" className="mt-2 text-[var(--warn)]">{sent.warning}</p> : null}
            </div>
          ) : (
            <>
              {ownProject ? (
                <div className="mb-3">
                  <span aria-hidden="true" className={LABEL}>What to send</span>
                  <ValueSelect
                    label="What to send"
                    className="w-full"
                    options={WHAT}
                    value={what}
                    disabled={sending}
                    onChange={(value) => {
                      setWhat(value);
                      setProblem("");
                    }}
                  />
                </div>
              ) : null}
              <span aria-hidden="true" className={LABEL}>Project</span>
              <ValueSelect
                label="Project"
                className="w-full"
                placeholder="Loading projects…"
                options={[
                  { value: NO_PROJECT, label: "No project" },
                  ...projects.map(({ id, name }) => ({ value: id, label: name })),
                  { value: NEW_PROJECT, label: "New project…" },
                ]}
                value={whole ? ownProject : ready || isNew ? projectId : ""}
                disabled={sending || restoring || whole}
                onChange={(value) => {
                  picked.current = true;
                  setProjectId(value);
                  setProblem("");
                }}
              />
              {isNew ? (
                <label className="mt-3 block">
                  <span className={LABEL}>Project name</span>
                  <input
                    ref={nameField}
                    type="text"
                    className={DIALOG_INPUT}
                    maxLength={PROJECT_NAME_MAX}
                    value={newName}
                    disabled={sending}
                    onChange={(event) => {
                      setNewName(event.target.value);
                      setProblem("");
                    }}
                  />
                </label>
              ) : null}
              {away ? (
                <div data-testid="send-project-away" className="mt-3 flex items-center justify-between gap-3 text-[12px] text-[var(--ink-soft)]">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    This document’s project, “{away.name}”, is in Archive. Restore it to update the work that is there.
                  </span>
                  <button type="button" className={`${buttonClass("ghost")} shrink-0`} disabled={sending || restoring} aria-busy={restoring || undefined} onClick={() => void restore()}>
                    {restoring ? <><Spinner />Restoring…</> : "Restore"}
                  </button>
                </div>
              ) : null}
              {list === "failed" ? (
                <div role="alert" className="mt-3 flex items-center justify-between gap-3 text-[12px] text-[var(--danger-text)]">
                  {failureWords("Could not load your projects", listError)}
                  <button type="button" className={`${buttonClass("ghost")} shrink-0`} disabled={sending} onClick={() => void loadProjects()}>
                    Try again
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
        <div className={DIALOG_FOOT}>
          {sent ? (
            <>
              <button type="button" className={buttonClass("ghost")} data-next-step={sent.openUrl ? undefined : ""} onClick={onClose}>Close</button>
              {sent.openUrl ? (
                <a data-state-control="" className={buttonClass("primary")} data-next-step="" href={sent.openUrl} target="_blank" rel="noreferrer" onClick={onClose}>Open {app}</a>
              ) : null}
            </>
          ) : (
            <>
              {problem ? <p role="alert" className="mr-1 min-w-0 flex-1 text-[12px] leading-4 text-[var(--danger-text)] [overflow-wrap:anywhere]">{problem}</p> : null}
              <button type="button" className={buttonClass("ghost")} disabled={sending} onClick={onClose}>Cancel</button>
              <button type="submit" className={`${buttonClass("primary")} min-w-[104px]`} data-next-step="" disabled={!ready || sending || restoring}>
                {sending ? <><Spinner />Sending…</> : "Send"}
              </button>
            </>
          )}
        </div>
      </form>
    </DialogScrim>,
    document.body,
  );
}
