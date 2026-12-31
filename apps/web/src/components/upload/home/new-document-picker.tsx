"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
import Link from "next/link";
import { lateWindow } from "@/components/late-window";
import { DIALOG_BODY, DIALOG_HEAD, DIALOG_NATIVE, DIALOG_SUB, DIALOG_TITLE } from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { useNativeDialogPresence } from "@/components/use-dialog-exit";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { SuiteIcon } from "@/components/ui/suite-icon";
import { ValueSelect } from "@/components/ui/value-select";
import { BLANK_PAGE_SIZES, buildBlankPdf, uniqueDocumentName } from "@/lib/blank-pdf";
import { useDialogFocus } from "@/lib/dialog-focus";
import { createClient } from "@/utils/supabase/client";
import { isDriveError, microsoftStatus } from "@/lib/microsoft-drive";
import { presetPageSizePt } from "@/lib/page-sizes";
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
import type { ImportSource } from "./import-source";
import { GoogleDrivePicker } from "./google-drive-picker";
import { AppLogo, ImportRow, OneDriveLogo } from "./new-import-row";
import { PaperTemplatesDialog, SIZE_OPTIONS } from "./paper-templates-dialog";
import { SURVEY_PDF_ONLY } from "./project-app-files";
import { OTHER_APPS, useOtherAppWork, type OtherApp } from "./use-other-app-work";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { TryAgainButton } from "@/components/try-again-button";
import { QUICK_PAPERS, driveWord, keepPaper, lastPaper, sheetPaths, sheetSize, type NewPaper, type QuickPaperId } from "@/vendor/survey-home/newImport.js";
import { iconChevronLeft, iconChevronRight, iconMoreHorizontal, iconUpload } from "@/vendor/survey-look/suiteIcons";
import { readUnits } from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";

const OneDrivePicker = lateWindow(() => import("../onedrive-picker").then((module) => module.OneDrivePicker), "Couldn’t open OneDrive");

export const DOCUMENT_FILE_ACCEPT = ".pdf,.vsdx,.xlsx,.xlsm,.kvjob,.jpg,.jpeg,.png,.webp,.heic,.heif";

type Entry = { id: string; name: string; projectId?: string; projectName?: string; path?: string; transferId?: string; openUrl?: string; hasCloudFile?: boolean; canImport?: boolean };
/** Shows in the window why a file was refused. False when the window has closed: the caller says it then. */
export type Refused = (words: string) => boolean;
type Props = {
  /** The account, for which other apps it has work in. */
  userId?: string | null;
  project?: ProjectEntry | null;
  onClose: () => void;
  /** Takes the file in. The window waits for it, and closes unless it is told why the file was refused. */
  onFile: (file: File, projectId: string | undefined, refused: Refused) => unknown;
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

async function accountDocuments(app: OtherApp, project?: ProjectEntry | null): Promise<Entry[]> {
  if (app === "Survey") {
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

const deviceStorage = () => { try { return window.localStorage; } catch { return null; } };
const startPaper = () => lastPaper(deviceStorage(), BLANK_PAGE_SIZES.map(({ id }) => id), readUnits() === "metric" ? "a4" : "letter");
const appOf = (source?: ImportSource | null): OtherApp | null => (source === "survey" ? "Survey" : source === "plot" ? "Plot" : null);

function Sheet({ id, box }: { id: QuickPaperId; box: { width: number; height: number } }) {
  const { width, height } = sheetSize(box);
  const paths = useMemo(() => sheetPaths(id, { width, height }), [id, width, height]);
  return (
    <svg className="is-paper" width={width} height={height} viewBox={`0 0 ${width} ${height}`} fill="none" aria-hidden="true">
      {Object.entries(paths).map(([tone, d]) => <path key={tone} className={`is-${tone}`} d={d} />)}
    </svg>
  );
}

/**
 * New / Import, Survey's small window (home/SuiteImportModal.jsx, KAL-1067): a
 * paper is one press away, with its size and turn above it, and under it one
 * row for each place a file can come from. An app is a row only when this
 * account has work there; its files open as a list in the same window. The
 * look is newImport.css and the papers are newImport.js, which all three apps
 * share. A click on the dim closes it.
 */
export function NewDocumentPicker({ project, userId, onClose, onFile, existingNames = [], storageOnly, initialSource, open = true, onSignIn }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const keepFocus = useDialogFocus(dialog);
  const guest = Boolean(onSignIn);
  const work = useOtherAppWork(guest || storageOnly ? null : userId, open);
  const first = appOf(initialSource);
  const [app, setApp] = useState<OtherApp | null>(guest ? null : first); // whose files the window lists
  const [paper, setPaper] = useState<NewPaper>(startPaper);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  /** The paper being made, or the file coming in. */
  const [doing, setDoing] = useState<string | null>(null);
  const busy = doing !== null;
  /** The file is on its way in. The window may be closed; it comes in all the same. */
  const [sending, setSending] = useState(false);
  const held = busy && !sending;
  const making = QUICK_PAPERS.some((item) => item.id === doing);
  const [openTemplates, setOpenTemplates] = useState(false);
  const [openMicrosoft, setOpenMicrosoft] = useState(false);
  const [signInTab, setSignInTab] = useState<Window | null | undefined>(undefined);
  const [microsoftConnected, setMicrosoftConnected] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [link, setLink] = useState("");
  const [dragDepth, setDragDepth] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const phone = usePhoneLayout();
  const pressedBackdrop = useRef(false);
  const canMake = !storageOnly && !initialSource;
  // The phone app can ask for one place: then only its row shows.
  const offers = (source: ImportSource) => !initialSource || first !== null || initialSource === source;
  const asksMicrosoft = !guest && offers("microsoft");
  const apps = guest || storageOnly || !offers("survey") ? [] : OTHER_APPS.filter((name) => work?.[name] || name === first);
  // Rows here from the start stand still; ones that come later glide in.
  const [early] = useState(() => new Set(apps));

  // For when a file has come in: is this window still here, and how to close it now.
  const live = useRef({ open, onClose });
  useEffect(() => {
    live.current = { open, onClose };
    return () => { live.current = { open: false, onClose }; };
  }, [open, onClose]);

  // Opens as a modal and fades out on the dialog exit time (KAL-907 round 5).
  useNativeDialogPresence(dialog, open && !openMicrosoft);
  // Android's Back: out of an app's list first, then out of the window.
  const backCloses = open && !openMicrosoft && !openTemplates;
  useBackLayer(backCloses, () => { if (!held) onClose(); });
  useBackLayer(backCloses && Boolean(app), () => { if (!held) show(null); });
  // Focus starts on the first paper, so a phone brings up no keyboard.
  useEffect(() => {
    if (open) start.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    (app ? back.current : opener.current)?.focus({ preventScroll: true });
  }, [app]);

  useEffect(() => {
    let active = true;
    if (!asksMicrosoft || openMicrosoft) return;
    void Promise.resolve().then(() => microsoftStatus(createClient())).then((status) => {
      if (active && !isDriveError(status)) setMicrosoftConnected(status.connected);
    }).catch(() => {});
    return () => { active = false; };
  }, [openMicrosoft, asksMicrosoft]);

  function openOneDrive() {
    // Not connected: the sign-in tab opens in this very click, and the
    // OneDrive dialog waits for it.
    const tab = microsoftConnected === false ? openSignInTab("Microsoft") : undefined;
    setSignInTab(() => tab);
    setMicrosoftConnected(null);
    setOpenMicrosoft(true);
  }

  useEffect(() => {
    if (!app) return;
    let active = true;
    accountDocuments(app, project).then(
      (rows) => { if (active) setEntries(rows); },
      (failure) => { if (active) setError(unplannedFailureWords("Could not load documents", failure)); },
    );
    return () => { active = false; };
  }, [app, project, attempt]);

  function show(next: OtherApp | null) {
    setEntries(null);
    setError("");
    setApp(next);
  }

  function changePaper(next: NewPaper) {
    setPaper(next);
    keepPaper(deviceStorage(), next);
  }

  async function picked(file: File, projectId = project?.id) {
    let refused = false;
    const refuse: Refused = (words) => {
      if (!live.current.open) return false;
      refused = true;
      setError(words);
      return true;
    };
    setDoing((now) => now ?? "file");
    setSending(true);
    setError("");
    try {
      await onFile(file, projectId, refuse);
    } catch (failure) {
      refuse(failureWords("Could not import the file.", failure));
    }
    setSending(false);
    setDoing(null);
    if (!refused && live.current.open) live.current.onClose();
  }

  async function importSurvey(entry: Entry) {
    setDoing(entry.id);
    setError("");
    try {
      if (!entry.path) throw new Error("This document has no PDF to import.");
      await picked(await downloadSurveyPdf(entry.name, entry.path), project?.id ?? entry.projectId);
    } catch (failure) {
      setError(failureWords("Could not import the document.", failure));
      setDoing(null);
    }
  }

  async function make(item: (typeof QUICK_PAPERS)[number]) {
    setDoing(item.id);
    setError("");
    try {
      await picked(await buildBlankPdf({ title: uniqueDocumentName(item.name, existingNames), ...paper, pages: item.pages, paper: item.paper }));
    } catch (failure) {
      setError(failureWords("Couldn’t make the document", failure));
      setDoing(null);
    }
  }

  if (openMicrosoft) return <OneDrivePicker signInTab={signInTab} connectLabel="Connect OneDrive / SharePoint" onPicked={(file) => void picked(file)} onClose={() => setOpenMicrosoft(false)} onNotOpened={setError} />;

  if (openTemplates && open) return <PaperTemplatesDialog existingNames={existingNames} start={paper}
    onCreate={(file) => { setOpenTemplates(false); void picked(file); }}
    onClose={() => { setOpenTemplates(false); onClose(); }} />;

  // Inside a project the list holds that project's files alone, so it must not
  // say the account has none. The words are the project page's own.
  const emptyWords = project
    ? `No ${app === "Plot" ? "Plot drawings" : "Survey documents"} in this project yet.`
    : app === "Plot" ? "No Plot jobs in your shared projects." : "No Survey documents yet.";
  const channel = webReleaseChannel();
  const pickFiles = (files: FileList | File[] | null | undefined) => {
    const list = Array.from(files ?? []);
    if (busy || !list.length) return;
    if (list.length > 1) {
      setError("Choose one file at a time.");
      return;
    }
    void picked(list[0]);
  };
  // A file can be dropped anywhere on the window.
  const trackDrag = (event: DragEvent<HTMLElement>, step: number) => {
    if (storageOnly || !Array.from(event.dataTransfer?.types ?? []).includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    if (!step) event.dataTransfer.dropEffect = busy ? "none" : "copy";
    else if (!busy) setDragDepth((depth) => Math.max(0, depth + step));
  };
  const signIn = () => { onClose(); onSignIn?.(); };
  const { widthPt, heightPt } = presetPageSizePt(paper.sizeId, paper.orientation) ?? { widthPt: 612, heightPt: 792 };
  const box = { width: widthPt, height: heightPt };
  const landscape = paper.orientation === "landscape";

  return (
    <dialog ref={dialog} aria-labelledby="new-document-heading" className={`${DIALOG_NATIVE} w-[400px] max-h-[85dvh] overflow-y-auto`}
      data-home-new-sheet=""
      onKeyDown={keepFocus}
      onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        const backdrop = pressedBackdrop.current && event.target === event.currentTarget;
        pressedBackdrop.current = false;
        if (backdrop && !held) onClose();
      }}
      onDragEnter={(event) => trackDrag(event, 1)}
      onDragOver={(event) => trackDrag(event, 0)}
      onDragLeave={(event) => trackDrag(event, -1)}
      onDrop={(event) => {
        if (storageOnly) return;
        event.preventDefault();
        event.stopPropagation();
        setDragDepth(0);
        pickFiles(event.dataTransfer.files);
      }}
      onCancel={(event) => { event.preventDefault(); if (!held) onClose(); }}>
      <header className={DIALOG_HEAD}>
        <div className="min-w-0">
          <h2 id="new-document-heading" className={DIALOG_TITLE}>{initialSource ? "Import into Walkthru" : storageOnly ? "Connected Storage" : "New / Import"}</h2>
          {project ? <p className={DIALOG_SUB}>Add to {project.name}</p> : null}
        </div>
        <DialogCloseButton onClick={onClose} disabled={held} touchTarget />
      </header>
      <div className={DIALOG_BODY}>
        {/* Opened on an app's list, the rows under it are few: the list keeps room of its own. */}
        <div className="new-import" data-page={app ? "list" : "main"} data-busy={busy} style={first ? { minHeight: 320 } : undefined}>
          <div className="new-import__main content-start">
            {canMake ? <section aria-labelledby={`${id}-new`}>
              <div className="new-import__head">
                <h3 id={`${id}-new`}>New document</h3>
                {phone ? (
                  <span className="new-import__pick">
                    <span aria-hidden="true">{SIZE_OPTIONS.find(({ value }) => value === paper.sizeId)?.label}</span>
                    <select aria-label="Page size" value={paper.sizeId} disabled={busy} onChange={(event) => changePaper({ ...paper, sizeId: event.target.value })}>
                      {SIZE_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </span>
                ) : (
                  <span className="new-import__size w-[176px]">
                    <ValueSelect label="Page size" value={paper.sizeId} options={SIZE_OPTIONS} disabled={busy} onChange={(sizeId) => changePaper({ ...paper, sizeId })} />
                  </span>
                )}
                <button type="button" className="new-import__turn" aria-label="Landscape" aria-pressed={landscape} disabled={busy}
                  data-tip={landscape ? "Turn upright" : "Turn on its side"} data-tip-side="below"
                  onClick={() => changePaper({ ...paper, orientation: landscape ? "portrait" : "landscape" })}>
                  <span aria-hidden="true" />
                </button>
              </div>
              <div className="new-import__papers">
                {QUICK_PAPERS.map((item, index) => <button key={item.id} ref={index === 0 ? start : undefined} type="button" className="new-import__paper"
                  data-new-paper={item.id} aria-label={item.name} aria-busy={doing === item.id || undefined} disabled={busy}
                  onClick={() => void make(item)}>
                  <span className="new-import__sheet">{doing === item.id ? <Spinner size={18} /> : <Sheet id={item.id} box={box} />}</span>
                  {item.label}
                </button>)}
                <button type="button" className="new-import__paper" aria-label="More papers" disabled={busy} onClick={() => setOpenTemplates(true)}>
                  <span className="new-import__sheet"><SuiteIcon icon={iconMoreHorizontal} size={20} /></span>
                  More
                </button>
              </div>
            </section> : null}
            <section className="new-import__from" aria-labelledby={`${id}-from`}>
              <h3 id={`${id}-from`}>Import</h3>
              {!storageOnly && offers("file") && <>
                <input ref={fileInput} aria-label="Choose file" type="file" hidden accept={guest ? DEVICE_PLAN_ACCEPT : DOCUMENT_FILE_ACCEPT} disabled={busy}
                  onChange={(event) => { pickFiles(event.target.files); event.target.value = ""; }} />
                <ImportRow icon={iconUpload} words={dragDepth > 0 ? "Drop it here" : "Choose a file"}
                  small={<small id={`${id}-formats`}>{guest ? "PDF, Visio, Excel or photo" : "PDF, Visio, Excel, job file or photo"}</small>}
                  aria-label="Choose a file" // also while it reads "Drop it here"
                  aria-describedby={`${id}-formats`} data-dragging={dragDepth > 0} disabled={busy}
                  onClick={() => fileInput.current?.click()} />
              </>}
              {offers("microsoft") && <ImportRow icon={<OneDriveLogo />} words="OneDrive / SharePoint" disabled={busy}
                side={driveWord({ signedIn: !guest, connected: microsoftConnected })}
                onClick={guest ? signIn : openOneDrive} />}
              {offers("drive") && <GoogleDrivePicker disabled={busy} onSignIn={guest ? signIn : undefined} onPicked={(file) => void picked(file)} onPickerVisibility={(visible) => {
                if (visible) dialog.current?.close();
                else dialog.current?.showModal?.();
              }} />}
              {apps.map((name) => {
                const row = <ImportRow key={name} icon={<AppLogo app={name} />} words={name} aria-haspopup="true" disabled={busy}
                  side={<SuiteIcon icon={iconChevronRight} size={14} />}
                  onClick={(event) => { opener.current = event.currentTarget; show(name); }} />;
                return early.has(name) ? row : <div key={name} className="new-import__late"><div>{row}</div></div>;
              })}
            </section>
          </div>
          {app && <section className="new-import__list" aria-label={`${app} files`}>
            <div className="new-import__bar">
              <button ref={back} type="button" className="new-import__back" disabled={busy} onClick={() => show(null)}>
                <SuiteIcon icon={iconChevronLeft} size={14} />{app}
              </button>
              <a href={app === "Plot" ? plotAppUrl(channel) : surveyAppUrl(channel)} target="_blank" rel="noreferrer">Open {app}</a>
            </div>
            <div className="new-import__files">
              {entries === null && !error && <p role="status">Loading {app} files…</p>}
              {entries === null && error && <div className="new-import__failed">
                <span>{`Your ${app} files could not be loaded.`}</span>
                <TryAgainButton className="new-import__button" onAgain={() => { setError(""); setAttempt(attempt + 1); }} />
              </div>}
              {entries?.length === 0 && <p>{emptyWords}</p>}
              {app === "Survey" && !!entries?.some(({ path }) => path) && <p className="new-import__note">{SURVEY_PDF_ONLY}</p>}
              {!!entries?.length && <ul>
                {entries.map((entry) => <li key={`${entry.projectId ?? ""}:${entry.id}`}>
                  <EntryRow entry={entry} busy={busy} importing={doing === entry.id} onImport={() => void importSurvey(entry)} />
                </li>)}
              </ul>}
            </div>
            <form className="new-import__transfer" noValidate onSubmit={(event) => {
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
              <input type="url" aria-label="Kal Voe transfer link" placeholder="Paste a transfer link" value={link} disabled={busy} onChange={(event) => setLink(event.target.value)} />
              <button type="submit" className="new-import__button" disabled={busy || !link.trim()}>Import link</button>
            </form>
          </section>}
        </div>
        {/* Always here, so the window never grows when words come (KAL-1001). */}
        <div className="new-import__said" style={{ "--new-import-foot": "10px" } as CSSProperties}>
          {busy ? <p role="status">{making ? "Making the document…" : "Importing into Walkthru…"}</p> : null}
          {error && !busy ? <p role="alert">{error}</p> : null}
        </div>
      </div>
    </dialog>
  );
}

/** One file of another app. The whole row imports it, when it can. */
function EntryRow({ entry, busy, importing, onImport }: { entry: Entry; busy: boolean; importing: boolean; onImport: () => void }) {
  const local = !entry.transferId && entry.openUrl && entry.hasCloudFile === false;
  const plot = Boolean(entry.openUrl || (entry.transferId && !entry.path));
  const href = entry.projectId && entry.canImport !== false ? (
    entry.transferId ? importHref(entry.projectId, { transfer: entry.transferId }) :
      entry.openUrl && !local ? importHref(entry.projectId, { plotJob: entry.id }) : null
  ) : null;
  const words = <span className="new-import__words">
    {entry.name}
    {entry.projectName ? <small>{entry.projectName}</small> : null}
    {!href && !plot && !entry.path && <small>No PDF is available for this document.</small>}
    {local && <small>{LOCAL_PLOT_JOB}</small>}
  </span>;
  if (href) return <Link className="new-import__row" href={href}>{words}<span className="new-import__side">Import</span></Link>;
  if (entry.path) return <button type="button" className="new-import__row" disabled={busy} onClick={onImport}>
    {words}<span className="new-import__side">{importing ? <Spinner size={14} /> : "Import"}</span>
  </button>;
  return <div className="new-import__row is-still">
    {words}
    {entry.openUrl ? <a className="new-import__link-out dialog-touch-pad" href={entry.openUrl}>Open in Plot to export</a> : null}
  </div>;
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
