"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { DIALOG_HEAD, DIALOG_INPUT, DIALOG_NATIVE, DIALOG_TITLE } from "@/components/dialog-look";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { useDialogFocus } from "@/lib/dialog-focus";
import { createClient } from "@/utils/supabase/client";
import { connectMicrosoft, isDriveError, microsoftStatus } from "@/lib/microsoft-drive";
import { webReleaseChannel } from "@/lib/release-channel";
import { plotAppUrl } from "@/lib/suite-apps";
import { importHref } from "@/lib/suite/import-link";
import { LOCAL_PLOT_JOB } from "@/lib/suite/plot-job";
import { createSuiteProject } from "@/lib/suite/project-client";
import type { ProjectAssets, ProjectEntry, ProjectList } from "@/lib/suite/project-types";
import { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { BUTTON, BUTTON_PRIMARY, PAGE_COUNT } from "./home-control-classes";
import { HomeSearchField } from "./home-search-field";
import type { ImportSource } from "./import-source";
import { GoogleDrivePicker } from "./google-drive-picker";

const OneDrivePicker = dynamic(() => import("../onedrive-picker").then((module) => module.OneDrivePicker), { ssr: false });

export const DOCUMENT_FILE_ACCEPT = ".pdf,.vsdx,.xlsx,.xlsm,.kvjob,.jpg,.jpeg,.png,.heic,.heif";

type Source = "survey" | "plot";
type Entry = { id: string; name: string; projectId?: string; path?: string; transferId?: string; openUrl?: string; hasCloudFile?: boolean; canImport?: boolean };
type Props = {
  project?: ProjectEntry | null;
  onClose: () => void;
  onFile: (file: File, projectId?: string) => void;
  onNewDocument?: () => Promise<void>;
  onProjectCreated: (project: ProjectEntry) => void;
  storageOnly?: boolean;
  initialSource?: ImportSource | null;
};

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
    return (data ?? []).map((row) => ({
      id: row.id, name: row.name, path: row.file_path, projectId: row.project_id,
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
        id: drawing.id, name: drawing.name, projectId: entry.id, transferId,
        hasCloudFile: drawing.hasCloudFile, canImport: entry.role !== "viewer",
        openUrl: plotAppUrl(channel, { project: entry.id, job: drawing.id }),
      });
    }
    entries.push(...packages.filter(({ transferId }) => !linked.has(transferId)).map(({ transferId, title }) => ({
      id: transferId, name: title || "Job package", projectId: entry.id, transferId,
    })));
  }
  return entries;
}

export async function downloadSurveyPdf(name: string, path: string): Promise<File> {
  const { data, error } = await createClient().storage.from("documents").download(path);
  if (error || !data) throw new Error("Could not download the Survey PDF.");
  return new File([data], `${name.replace(/\.pdf$/i, "")}.pdf`, { type: "application/pdf" });
}

export function NewDocumentPicker({ project, onClose, onFile, onNewDocument, onProjectCreated, storageOnly, initialSource }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keepFocus = useDialogFocus(dialog);
  const [source, setSource] = useState<Source | null>(
    initialSource === "survey" || initialSource === "plot" ? initialSource : null,
  );
  const showMicrosoft = !initialSource || initialSource === "microsoft";
  const showDrive = !initialSource || initialSource === "drive";
  const [search, setSearch] = useState("");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [openMicrosoft, setOpenMicrosoft] = useState(false);
  const [microsoftConnected, setMicrosoftConnected] = useState<boolean | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [name, setName] = useState("");
  const [attempt, setAttempt] = useState(0);
  const query = search.trim().toLowerCase();
  const results = entries?.filter(({ name }) => !query || name.toLowerCase().includes(query));

  useEffect(() => {
    const node = dialog.current;
    if (openMicrosoft || !node) return;
    node.showModal?.();
    return () => { if (node.open) node.close(); };
  }, [openMicrosoft]);

  useEffect(() => {
    let active = true;
    if (!showMicrosoft) return;
    void Promise.resolve().then(() => microsoftStatus(createClient())).then((status) => {
      if (active && !isDriveError(status)) setMicrosoftConnected(status.connected);
    }).catch(() => {});
    return () => { active = false; };
  }, [showMicrosoft]);

  async function openOneDrive() {
    if (microsoftConnected !== false) {
      setOpenMicrosoft(true);
      return;
    }
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    setError("");
    setBusy(true);
    try {
      const result = await connectMicrosoft(createClient(), {
        open: (url) => {
          if (!tab || tab.closed) return window.open(url, "_blank", "noopener");
          tab.location.href = url;
          return tab;
        },
      });
      if (!result.ok) throw new Error(result.error);
      setMicrosoftConnected(true);
      setOpenMicrosoft(true);
    } catch {
      tab?.close();
      setOpenMicrosoft(true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!source) return;
    let active = true;
    accountDocuments(source, project).then(
      (rows) => { if (active) setEntries(rows); },
      () => { if (active) setError("Could not load documents. Try again."); },
    );
    return () => { active = false; };
  }, [source, project, attempt]);

  function picked(file: File, projectId = project?.id) {
    onFile(file, projectId);
    onClose();
  }

  async function importSurvey(entry: Entry) {
    setBusy(true);
    setError("");
    try {
      if (!entry.path) throw new Error("This document has no PDF to import.");
      picked(await downloadSurveyPdf(entry.name, entry.path), project?.id ?? entry.projectId);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not import the document.");
      setBusy(false);
    }
  }

  if (openMicrosoft) return <OneDrivePicker connectLabel="Connect OneDrive / SharePoint" onPicked={picked} onClose={() => setOpenMicrosoft(false)} />;

  return (
    <dialog ref={dialog} aria-labelledby="new-document-heading" className={`${DIALOG_NATIVE} w-[560px] max-h-[85dvh] overflow-y-auto`}
      onKeyDown={keepFocus}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <header className={DIALOG_HEAD}>
        <h2 id="new-document-heading" className={DIALOG_TITLE}>{initialSource ? "Import into Walkthru" : storageOnly ? "Connected Storage" : "New / Import"}</h2>
        <DialogCloseButton onClick={onClose} disabled={busy} touchTarget />
      </header>
      <div className="space-y-4 px-[18px] pb-[18px]">
        {!storageOnly && (!initialSource || source) && <>
          {!initialSource && <div className="flex flex-wrap gap-2">
            {onNewDocument && <button className={BUTTON} disabled={busy} onClick={() => {
              setBusy(true);
              setError("");
              void onNewDocument().then(onClose, (failure) => { setBusy(false); setError(failure.message); });
            }}>New document</button>}
            {!project && <button className={BUTTON} aria-expanded={newProject} disabled={busy} onClick={() => setNewProject(!newProject)}>New project</button>}
          </div>}
          {newProject && <form className="flex gap-2" onSubmit={(event) => {
            event.preventDefault();
            if (busy || !name.trim()) return;
            setBusy(true);
            setError("");
            void createSuiteProject(name.trim()).then((entry) => { onProjectCreated(entry); onClose(); },
              (failure) => { setBusy(false); setError(failure.message); });
          }}>
            <input className={`${DIALOG_INPUT} min-w-0 flex-1`} aria-label="Project name" placeholder="Project name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
            <button className={BUTTON_PRIMARY} disabled={busy || !name.trim()}>Create project</button>
          </form>}
          <section aria-label="From your Kal Voe account" className="space-y-2">
            <h3 className="text-sm font-semibold">From your Kal Voe account</h3>
            <div className="flex gap-2">
              {(["survey", "plot"] as const).map((app) => <button key={app} className={BUTTON} aria-pressed={app === source}
                onClick={() => {
                  if (app === source) return;
                  setEntries(null);
                  setSearch("");
                  setError("");
                  setSource(app);
                }} disabled={busy}>{app === "survey" ? "Survey" : "Plot"}</button>)}
            </div>
            {source && entries === null && !error && <p role="status" className={PAGE_COUNT}>Loading documents…</p>}
            {source && entries === null && error && <button className={BUTTON} onClick={() => { setError(""); setAttempt(attempt + 1); }}>Try again</button>}
            {entries?.length === 0 && <p className={PAGE_COUNT}>{source === "plot" ? "No Plot drawings in your projects yet." : "No Survey documents yet."}</p>}
            {!!entries?.length && <HomeSearchField label={source === "plot" ? "Search Plot drawings" : "Search Survey documents"} value={search} onChange={setSearch} />}
            {!!entries?.length && !results?.length && <p className={PAGE_COUNT} role="status">No names match your search.</p>}
            {!!results?.length && <ul className="max-h-48 divide-y divide-[var(--rule)] overflow-y-auto rounded-md border border-[var(--rule)]">
              {results.map((entry) => {
                const href = entry.projectId && entry.canImport !== false && (
                  entry.transferId ? importHref(entry.projectId, { transfer: entry.transferId }) :
                    entry.openUrl && entry.hasCloudFile !== false ? importHref(entry.projectId, { plotJob: entry.id }) : null
                );
                return <li key={`${entry.projectId ?? ""}:${entry.id}`} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="break-words">{entry.name}</p>
                    {!href && source === "survey" && !entry.path && <p className={PAGE_COUNT}>No PDF is available for this document.</p>}
                    {!entry.transferId && entry.openUrl && entry.hasCloudFile === false && <p className={PAGE_COUNT}>{LOCAL_PLOT_JOB}</p>}
                  </div>
                  {href ? <Link className={BUTTON} href={href}>Import into Walkthru</Link> :
                    entry.openUrl ? <a className={BUTTON} href={entry.openUrl}>Open in Plot</a> :
                      <button className={BUTTON} disabled={!entry.path || busy} onClick={() => void importSurvey(entry)}>Import PDF into Walkthru</button>}
                </li>;
              })}
            </ul>}
          </section>
        </>}
        {(showMicrosoft || showDrive) && <section aria-label="From Cloud Storage" className="space-y-2 border-t border-[var(--rule)] pt-3">
          <h3 className="text-sm font-semibold">From Cloud Storage</h3>
          <div className="flex flex-col items-start gap-2">
            {showMicrosoft && <button className={BUTTON} disabled={busy} onClick={() => void openOneDrive()}>
              {microsoftConnected === false ? "Connect OneDrive / SharePoint" : "OneDrive / SharePoint"}
            </button>}
            {showDrive && <GoogleDrivePicker disabled={busy} onPicked={picked} onPickerVisibility={(visible) => {
              if (visible) dialog.current?.close();
              else dialog.current?.showModal?.();
            }} />}
          </div>
        </section>}
        {!storageOnly && (!initialSource || initialSource === "file") && <section aria-label="From this device" className="space-y-2 border-t border-[var(--rule)] pt-3">
          <h3 className="text-sm font-semibold">From this device</h3>
          <p className={PAGE_COUNT}>PDF, Visio, Excel as reference pages, job packages and images</p>
          <label className={BUTTON_PRIMARY}>
            Choose file
            <input aria-label="Choose file" type="file" accept={DOCUMENT_FILE_ACCEPT} className="sr-only" disabled={busy}
              onChange={(event) => { const file = event.target.files?.[0]; if (file) picked(file); }} />
          </label>
        </section>}
        {error && <p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p>}
      </div>
    </dialog>
  );
}
