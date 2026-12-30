"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { lateWindow } from "@/components/late-window";
import { DIALOG_HEAD, DIALOG_NATIVE, DIALOG_SUB, DIALOG_TITLE } from "@/components/dialog-look";
import { useNativeDialogPresence } from "@/components/use-dialog-exit";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { useDialogFocus } from "@/lib/dialog-focus";
import { createClient } from "@/utils/supabase/client";
import { isDriveError, microsoftStatus } from "@/lib/microsoft-drive";
import { usePhoneLayout } from "@/lib/phone-layout";
import { openSignInTab } from "@/lib/sign-in-tab";
import { webReleaseChannel } from "@/lib/release-channel";
import { plotAppUrl, surveyAppUrl } from "@/lib/suite-apps";
import { importHref } from "@/lib/suite/import-link";
import { LOCAL_PLOT_JOB } from "@/lib/suite/plot-job";
import type { ProjectAssets, ProjectEntry, ProjectList } from "@/lib/suite/project-types";
import { listSuiteTransfers, SUITE_UUID } from "@/lib/suite/suite-transfer";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";
import { Spinner } from "@/components/spinner";
import { DEVICE_PLAN_ACCEPT } from "@/components/device/device-files";
import { BUTTON, PAGE_COUNT } from "./home-control-classes";
import type { ImportSource } from "./import-source";
import { GoogleDrivePicker } from "./google-drive-picker";
import { HomeIcon } from "./home-icons";
import { PaperTemplatesDialog, buildNotebookPaper } from "./paper-templates-dialog";
import { SURVEY_PDF_ONLY } from "./project-app-files";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { TryAgainButton } from "@/components/try-again-button";

const OneDrivePicker = lateWindow(() => import("../onedrive-picker").then((module) => module.OneDrivePicker), "Couldn’t open OneDrive");

export const DOCUMENT_FILE_ACCEPT = ".pdf,.vsdx,.xlsx,.xlsm,.kvjob,.jpg,.jpeg,.png,.webp,.heic,.heif";

type Source = "survey" | "plot";
type Entry = { id: string; name: string; projectId?: string; projectName?: string; path?: string; transferId?: string; openUrl?: string; hasCloudFile?: boolean; canImport?: boolean };
type Props = {
  project?: ProjectEntry | null;
  onClose: () => void;
  onFile: (file: File, projectId?: string) => void;
  /** Opens New blank document in this box's place. */
  onNewDocument?: () => void;
  /** Opens Create project in this box's place. */
  onNewProject?: () => void;
  /** Names already on the list, so a made paper takes a free one. */
  existingNames?: readonly string[];
  storageOnly?: boolean;
  initialSource?: ImportSource | null;
  /** False while it fades out (its parent keeps it for the exit). */
  open?: boolean;
  /** No account (the phone app's Home without one): the account's files and
   * cloud storage ask to sign in, and only a PDF can be opened (Survey's
   * SuiteImportModal, signed out). */
  onSignIn?: () => void;
};

/** The name of each project the files are in, by id. A list without them still
 * works, so a failure here only leaves the names out. */
async function projectNames(db: ReturnType<typeof createClient>, rows: readonly { project_id: string | null }[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap((row) => row.project_id ?? []))];
  if (!ids.length) return new Map();
  try {
    const { data } = await db.schema("public").from("projects").select("id,name").in("id", ids);
    return new Map((data ?? []).map((row) => [row.id, row.name]));
  } catch {
    return new Map();
  }
}

async function accountDocuments(source: Source, project?: ProjectEntry | null): Promise<Entry[]> {
  if (source === "survey") {
    const db = createClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) throw new Error("Sign in to see Survey documents.");
    let query = db.schema("public").from("documents").select("id,name,file_path,project_id").is("user_archived_at", null).is("superseded_by", null).eq("archived", false);
    query = project ? query.eq("project_id", project.id) : query.eq("user_id", user.id);
    const { data, error } = await query.order("name");
    if (error) throw error;
    let transfers: Awaited<ReturnType<typeof listSuiteTransfers>>["transfers"] = [];
    if (project) ({ transfers } = await listSuiteTransfers(project.id).catch(() => ({ transfers: [] })));
    const names = project ? new Map<string, string>() : await projectNames(db, data ?? []);
    return (data ?? []).map((row) => ({
      id: row.id, name: row.name, path: row.file_path, projectId: row.project_id, projectName: names.get(row.project_id),
      transferId: transfers.find((item) => item.sourceApp === "survey" && item.metadata?.sourceId === row.id)?.transferId,
    }));
  }

  const projects: ProjectEntry[] = [];
  if (project) projects.push(project);
  else {
    let offset: number | null = 0;
    while (offset !== null) {
      const response = await fetch(`/api/suite/projects?offset=${offset}`);
      if (!response.ok) throw new Error("Could not load projects.");
      const page: ProjectList = await response.json();
      projects.push(...page.projects);
      offset = page.nextOffset;
    }
  }
  const entries: Entry[] = [];
  const nameOf = (entry: ProjectEntry) => (project ? undefined : entry.name);
  const channel = webReleaseChannel();
  for (const entry of projects) {
    const [response, { transfers }] = await Promise.all([
      fetch(`/api/suite/projects?project=${encodeURIComponent(entry.id)}`),
      entry.role === "viewer" ? Promise.resolve({ transfers: [] }) : listSuiteTransfers(entry.id).catch(() => ({ transfers: [] })),
    ]);
    if (!response.ok) throw new Error("Could not load Plot documents.");
    const detail: ProjectAssets = await response.json();
    const packages = transfers.filter(({ sourceApp }) => sourceApp === "plot");
    const linked = new Set<string>();
    for (const drawing of detail.drawings) {
      const transferId = drawing.transferId ?? packages.find((item) => item.metadata?.sourceId === drawing.id)?.transferId;
      if (transferId) linked.add(transferId);
      entries.push({
        id: drawing.id, name: drawing.name, projectId: entry.id, projectName: nameOf(entry), transferId,
        hasCloudFile: drawing.hasCloudFile, canImport: entry.role !== "viewer",
        openUrl: plotAppUrl(channel, { project: entry.id, job: drawing.id }),
      });
    }
    entries.push(...packages.filter(({ transferId }) => !linked.has(transferId)).map(({ transferId, title }) => ({
      id: transferId, name: title || "Job file", projectId: entry.id, projectName: nameOf(entry), transferId,
    })));
  }
  return entries;
}

export async function downloadSurveyPdf(name: string, path: string): Promise<File> {
  const { data, error } = await createClient().storage.from("documents").download(path);
  if (error || !data) throw new Error("Could not download the Survey PDF.");
  return new File([data], `${name.replace(/\.pdf$/i, "")}.pdf`, { type: "application/pdf" });
}

export function NewDocumentPicker({ project, onClose, onFile, onNewDocument, onNewProject, existingNames = [], storageOnly, initialSource, open = true, onSignIn }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keepFocus = useDialogFocus(dialog);
  // Survey's box shows the first app's files at once; Walkthru's first is Survey.
  const guest = Boolean(onSignIn);
  const [source, setSource] = useState<Source | null>(
    guest ? null : initialSource === "survey" || initialSource === "plot" ? initialSource : initialSource ? null : "survey",
  );
  const showMicrosoft = !guest && (!initialSource || initialSource === "microsoft");
  const showDrive = !guest && (!initialSource || initialSource === "drive");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  /** What is running: a file coming in, or notebook paper being made. */
  const [busyWith, setBusyWith] = useState<"import" | "notebook" | null>(null);
  const busy = busyWith !== null;
  const [openTemplates, setOpenTemplates] = useState(false);
  const [openMicrosoft, setOpenMicrosoft] = useState(false);
  const [signInTab, setSignInTab] = useState<Window | null | undefined>(undefined);
  const [microsoftConnected, setMicrosoftConnected] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [link, setLink] = useState("");
  const [dragDepth, setDragDepth] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const linkField = useRef<HTMLInputElement>(null);
  const phone = usePhoneLayout();
  const pressedBackdrop = useRef(false);
  // Survey's list has no search of its own: every file, a to z.
  const results = entries;

  // Opens as a modal and fades out on the dialog exit time (KAL-907 round 5).
  useNativeDialogPresence(dialog, open && !openMicrosoft);
  // The first text field takes focus, as in Survey's box; not on a phone,
  // where it would bring up the keyboard.
  useEffect(() => {
    if (open && !phone) linkField.current?.focus({ preventScroll: true });
  }, [open, phone]);

  useEffect(() => {
    let active = true;
    if (!showMicrosoft || openMicrosoft) return;
    void Promise.resolve().then(() => microsoftStatus(createClient())).then((status) => {
      if (active && !isDriveError(status)) setMicrosoftConnected(status.connected);
    }).catch(() => {});
    return () => { active = false; };
  }, [openMicrosoft, showMicrosoft]);

  function openOneDrive() {
    // Not connected: the sign-in tab opens in this very click, and the
    // OneDrive dialog waits for it.
    const tab = microsoftConnected === false ? openSignInTab("Microsoft") : undefined;
    setSignInTab(() => tab);
    setMicrosoftConnected(null);
    setOpenMicrosoft(true);
  }

  useEffect(() => {
    if (!source) return;
    let active = true;
    accountDocuments(source, project).then(
      (rows) => { if (active) setEntries(rows); },
      (failure) => { if (active) setError(unplannedFailureWords("Could not load documents", failure)); },
    );
    return () => { active = false; };
  }, [source, project, attempt]);

  function picked(file: File, projectId = project?.id) {
    onFile(file, projectId);
    onClose();
  }

  async function importSurvey(entry: Entry) {
    setBusyWith("import");
    setError("");
    try {
      if (!entry.path) throw new Error("This document has no PDF to import.");
      picked(await downloadSurveyPdf(entry.name, entry.path), project?.id ?? entry.projectId);
    } catch (failure) {
      setError(failureWords("Could not import the document.", failure));
      setBusyWith(null);
    }
  }

  async function makeNotebookPaper() {
    setBusyWith("notebook");
    setError("");
    try {
      picked(await buildNotebookPaper(existingNames));
    } catch {
      setError("Could not make the notebook paper. Try again.");
      setBusyWith(null);
    }
  }

  if (openMicrosoft) return <OneDrivePicker signInTab={signInTab} connectLabel="Connect OneDrive / SharePoint" onPicked={picked} onClose={() => setOpenMicrosoft(false)} onNotOpened={setError} />;

  if (openTemplates && open) return <PaperTemplatesDialog existingNames={existingNames}
    onCreate={(file) => { setOpenTemplates(false); picked(file); }}
    onClose={() => { setOpenTemplates(false); onClose(); }} />;

  const appName = source === "plot" ? "Plot" : "Survey";
  // Inside a project the list holds that project's files alone, so it must not
  // say the account has none. The words are the project page's own.
  const emptyWords = project
    ? `No ${source === "plot" ? "Plot drawings" : "Survey documents"} in this project yet.`
    : source === "plot" ? "No Plot jobs in your shared projects." : "No Survey documents yet.";
  const channel = webReleaseChannel();
  const appUrl = source === "plot" ? plotAppUrl(channel) : surveyAppUrl(channel);
  const pickFiles = (files: FileList | File[] | null | undefined) => {
    const list = Array.from(files ?? []);
    if (busy || !list.length) return;
    if (list.length > 1) {
      setError("Choose one file at a time.");
      return;
    }
    picked(list[0]);
  };
  const fromDragged = (event: DragEvent<HTMLElement>) => Array.from(event.dataTransfer?.types ?? []).includes("Files");

  // Survey's New / Import (SuiteImportModal, suiteImport.css; KAL-907 round
  // 5): a 640px DialogCard with the dim and its x; the create buttons on top,
  // then From your Kal Voe account (a box with the Survey / Plot switch and
  // Open link in its head and the file list under it, then the transfer link
  // field), From Cloud Storage (buttons in a row) and From this device (the
  // dashed 64px drop zone). Sections 18px apart, a line between them. A click
  // on the dim closes it; it fades out on the dialog exit.
  return (
    <dialog ref={dialog} aria-labelledby="new-document-heading" className={`${DIALOG_NATIVE} w-[640px] max-h-[85dvh] overflow-y-auto`}
      data-home-new-sheet=""
      onKeyDown={keepFocus}
      onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        const backdrop = pressedBackdrop.current && event.target === event.currentTarget;
        pressedBackdrop.current = false;
        if (backdrop && !busy) onClose();
      }}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <header className={DIALOG_HEAD}>
        <div className="min-w-0">
          <h2 id="new-document-heading" className={DIALOG_TITLE}>{initialSource ? "Import into Walkthru" : storageOnly ? "Connected Storage" : "New / Import"}</h2>
          {project ? <p className={DIALOG_SUB}>Add to {project.name}</p> : null}
        </div>
        <DialogCloseButton onClick={onClose} disabled={busy} touchTarget />
      </header>
      <div className="suite-import px-[18px] pb-[18px]">
        {!storageOnly && !initialSource && (onNewDocument || onNewProject) ? <section aria-label="Create in Walkthru">
          <div className="suite-import-actions">
            {onNewDocument && <button type="button" className={BUTTON} disabled={busy} onClick={() => { onClose(); onNewDocument(); }}>New document</button>}
            {onNewProject && <button type="button" className={BUTTON} disabled={busy} onClick={() => { onClose(); onNewProject(); }}>New project</button>}
            {onNewDocument && <>
              <button type="button" className={BUTTON} disabled={busy} aria-busy={busyWith === "notebook" || undefined} onClick={() => void makeNotebookPaper()}>Notebook paper</button>
              <button type="button" className={BUTTON} disabled={busy} onClick={() => setOpenTemplates(true)}>Other templates</button>
            </>}
          </div>
        </section> : null}
        {guest ? <>
          <section aria-label="From your Kal Voe account">
            <h3>From your Kal Voe account</h3>
            <button type="button" className={BUTTON} onClick={() => { onClose(); onSignIn?.(); }}>Sign in to see your Kal Voe files</button>
          </section>
          <section aria-label="From Cloud Storage">
            <h3>From Cloud Storage</h3>
            <p className="text-[12px] leading-[1.4] text-[var(--ink-soft)]">Sign in to use OneDrive, SharePoint, or Google Drive.</p>
          </section>
        </> : null}
        {!guest && !storageOnly && (!initialSource || source) ? <section aria-label="From your Kal Voe account">
          <h3>From your Kal Voe account</h3>
          <div className="suite-import-account">
            <div className="suite-import-account-nav">
              <div role="group" aria-label="Kal Voe source" className="suite-import-sources">
                {(["survey", "plot"] as const).map((app) => <button key={app} type="button" className={BUTTON} aria-pressed={app === source}
                  onClick={() => {
                    if (app === source) return;
                    setEntries(null);
                    setError("");
                    setSource(app);
                  }} disabled={busy}>{app === "survey" ? "Survey" : "Plot"}</button>)}
              </div>
              <a href={appUrl} target="_blank" rel="noreferrer" className="touch-hit relative text-[12px] text-[var(--ink-soft)] underline underline-offset-2 transition-colors duration-[var(--motion-state)] hover:text-[var(--ink)] active:text-[var(--ink-muted)] active:duration-0">Open {appName}</a>
            </div>
            <section aria-label={`${appName} files`} className="suite-import-results">
              {entries === null && !error && <p role="status" className={PAGE_COUNT}>Loading {appName} files…</p>}
              {entries === null && error && <TryAgainButton className={BUTTON} onAgain={() => { setError(""); setAttempt(attempt + 1); }} />}
              {entries?.length === 0 && <p className={PAGE_COUNT}>{emptyWords}</p>}
              {source === "survey" && !!results?.some(({ path }) => path) && <p className="pb-2 text-[12px] leading-[1.4] text-[var(--ink-soft)]">{SURVEY_PDF_ONLY}</p>}
              {!!results?.length && <ul className="suite-import-list">
                {results.map((entry) => {
                  const href = entry.projectId && entry.canImport !== false && (
                    entry.transferId ? importHref(entry.projectId, { transfer: entry.transferId }) :
                      entry.openUrl && entry.hasCloudFile !== false ? importHref(entry.projectId, { plotJob: entry.id }) : null
                  );
                  return <li key={`${entry.projectId ?? ""}:${entry.id}`}>
                    <span>
                      {entry.name}
                      {entry.projectName ? <small>{entry.projectName}</small> : null}
                      {!href && source === "survey" && !entry.path && <small>No PDF is available for this document.</small>}
                      {!entry.transferId && entry.openUrl && entry.hasCloudFile === false && <small>{LOCAL_PLOT_JOB}</small>}
                    </span>
                    {href ? <Link className={BUTTON} href={href}>Import into Walkthru</Link> :
                      entry.openUrl ? <a data-state-control="" className={BUTTON} href={entry.openUrl}>Open in Plot to export</a> :
                        <button type="button" className={BUTTON} disabled={!entry.path || busy} onClick={() => void importSurvey(entry)}>Import into Walkthru</button>}
                  </li>;
                })}
              </ul>}
            </section>
          </div>
          {!initialSource && <form className="suite-import-link" noValidate onSubmit={(event) => {
            event.preventDefault();
            const target = readTransferLink(link.trim());
            if (!target) {
              setError("Enter a valid Kal Voe transfer link.");
              return;
            }
            setError("");
            onClose();
            window.location.assign(importHref(target.project, { transfer: target.transfer }));
          }}>
            <label htmlFor="new-document-transfer-link" className="text-[12px] text-[var(--ink-soft)]">Kal Voe transfer link</label>
            <input ref={linkField} id="new-document-transfer-link" type="url" value={link} disabled={busy} onChange={(event) => setLink(event.target.value)} className="text-[13px] phone:text-[16px] outline-none focus:border-[var(--text-muted)]" />
            <button type="submit" className={BUTTON} disabled={busy || !link.trim()}>Import link</button>
          </form>}
        </section> : null}
        {(showMicrosoft || showDrive) && <section aria-label="From Cloud Storage">
          <h3>From Cloud Storage</h3>
          <div className="suite-import-actions">
            {showMicrosoft && <button type="button" className={BUTTON} disabled={busy} onClick={openOneDrive}>
              {microsoftConnected === false ? "Connect OneDrive / SharePoint" : "OneDrive / SharePoint"}
            </button>}
            {showDrive && <GoogleDrivePicker disabled={busy} onPicked={picked} onPickerVisibility={(visible) => {
              if (visible) dialog.current?.close();
              else dialog.current?.showModal?.();
            }} />}
          </div>
        </section>}
        {!storageOnly && (!initialSource || initialSource === "file") && <section aria-label="From this device">
          <h3>From this device</h3>
          <input ref={fileInput} aria-label="Choose file" type="file" accept={guest ? DEVICE_PLAN_ACCEPT : DOCUMENT_FILE_ACCEPT} className="sr-only" tabIndex={-1} disabled={busy}
            onChange={(event) => { const files = event.target.files; pickFiles(files); event.target.value = ""; }} />
          <button type="button" className="suite-import-drop" data-dragging={dragDepth > 0 ? "true" : "false"} disabled={busy}
            aria-describedby="new-document-file-formats"
            onClick={() => fileInput.current?.click()}
            onDragEnter={(event) => { if (!fromDragged(event)) return; event.preventDefault(); event.stopPropagation(); setDragDepth((depth) => depth + 1); }}
            onDragOver={(event) => { if (!fromDragged(event)) return; event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = busy ? "none" : "copy"; }}
            onDragLeave={(event) => { if (!fromDragged(event)) return; event.preventDefault(); event.stopPropagation(); setDragDepth((depth) => Math.max(0, depth - 1)); }}
            onDrop={(event) => { event.preventDefault(); event.stopPropagation(); setDragDepth(0); pickFiles(event.dataTransfer.files); }}>
            <HomeIcon name="upload" size={19} />
            <span>
              <strong>Choose a file</strong><span className="suite-import-drop-hint"> or drop it here</span>
              <small id="new-document-file-formats">{guest ? "PDF, Visio, or photo" : "PDF, Visio, Excel, Kal Voe job (.kvjob), or photo"}</small>
            </span>
          </button>
        </section>}
      </div>
      <footer className={`suite-import-feedback${busy || error ? " is-on" : ""}`}>
        {busy ? <p role="status" className="suite-import-progress"><Spinner size={14} />{busyWith === "notebook" ? "Making the notebook paper…" : "Importing into Walkthru…"}</p> : null}
        {error ? <p role="alert" className="suite-import-error">{error}</p> : null}
      </footer>
    </dialog>
  );
}

/** A Kal Voe transfer link (any app's import address with ?transfer= and, for
 * one sent to a project, ?project=), as Survey's readSuiteTransferLink reads it. */
export function readTransferLink(text: string): { project: string; transfer: string } | null {
  try {
    const url = new URL(text);
    const project = url.searchParams.get("project") ?? "";
    const transfer = url.searchParams.get("transfer") ?? "";
    return (!project || SUITE_UUID.test(project)) && SUITE_UUID.test(transfer) ? { project, transfer } : null;
  } catch {
    return null;
  }
}
