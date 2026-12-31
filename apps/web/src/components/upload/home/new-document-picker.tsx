"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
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
import { fileListsFor } from "@/lib/file-lists";
import { driveConnections } from "@/lib/microsoft-drive";
import { presetPageSizePt } from "@/lib/page-sizes";
import { usePhoneLayout } from "@/lib/phone-layout";
import { webReleaseChannel } from "@/lib/release-channel";
import { plotAppUrl, surveyAppUrl } from "@/lib/suite-apps";
import { importHref } from "@/lib/suite/import-link";
import { LOCAL_PLOT_JOB } from "@/lib/suite/plot-job";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { SUITE_UUID } from "@/lib/suite/suite-transfer";
import { Spinner } from "@/components/spinner";
import { DEVICE_PLAN_ACCEPT } from "@/components/device/device-files";
import type { ImportSource } from "./import-source";
import type { FileBrowserStart } from "../file-browser-window";
import { AppLogo, GoogleDriveLogo, ImportRow, OneDriveLogo } from "./new-import-row";
import { fileKey, inPlace, otherAppFiles, type OtherAppFile } from "./other-app-files";
import { PaperTemplatesDialog, SIZE_OPTIONS } from "./paper-templates-dialog";
import { SURVEY_PDF_ONLY } from "./project-app-files";
import { OTHER_APPS, useOtherAppWork, type OtherApp } from "./use-other-app-work";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { TryAgainButton } from "@/components/try-again-button";
import { QUICK_PAPERS, driveWord, keepPaper, lastPaper, sheetPaths, sheetSize, type NewPaper, type QuickPaperId } from "@/vendor/survey-home/newImport.js";
import { iconChevronLeft, iconChevronRight, iconMoreHorizontal, iconUpload } from "@/vendor/survey-look/suiteIcons";
import { readUnits } from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";

const loadFileBrowser = () => import("../file-browser-window");
const FileBrowserWindow = lateWindow(() => loadFileBrowser().then((module) => module.FileBrowserWindow), "Couldn’t open your files");
/** A list read this lately is not asked for again when the window opens. */
const LIST_FRESH = 30_000;

export const DOCUMENT_FILE_ACCEPT = ".pdf,.vsdx,.xlsx,.xlsm,.kvjob,.jpg,.jpeg,.png,.webp,.heic,.heif";

/** One app's files: what shows, and whether the answer to the newest question is in. */
type AppList = { rows: OtherAppFile[]; done?: boolean; failed?: boolean };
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
  const kept = fileListsFor(userId);
  const listKey = (name: OtherApp) => `apps/${name}${project ? `/${project.id}` : ""}`;
  // As this device saw them last time, until the answer is in (KAL-1082).
  const [lists, setLists] = useState<Partial<Record<OtherApp, AppList>>>({});
  const asked = useRef<Partial<Record<OtherApp, number>>>({});
  const [error, setError] = useState("");
  /** The paper being made, or the file coming in. */
  const [doing, setDoing] = useState<string | null>(null);
  const busy = doing !== null;
  /** The file is on its way in. The window may be closed; it comes in all the same. */
  const [sending, setSending] = useState(false);
  const held = busy && !sending;
  const making = QUICK_PAPERS.some((item) => item.id === doing);
  const [openTemplates, setOpenTemplates] = useState(false);
  const [openFiles, setOpenFiles] = useState<FileBrowserStart | null>(null);
  const [drives, setDrives] = useState<{ microsoft: boolean; google: boolean } | null>(null);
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
  const asksDrives = !guest && (offers("microsoft") || offers("drive"));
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
  useNativeDialogPresence(dialog, open && !openFiles);
  // Android's Back: out of an app's list first, then out of the window.
  const backCloses = open && !openFiles && !openTemplates;
  useBackLayer(backCloses, () => { if (!held) onClose(); });
  useBackLayer(backCloses && Boolean(app), () => { if (!held) show(null); });
  // Focus starts on the first paper, so a phone brings up no keyboard.
  useEffect(() => {
    if (open) start.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    (app ? back.current : opener.current)?.focus({ preventScroll: true });
  }, [app]);

  // Which drives are connected, and then their first lists: the file window
  // opens with its files in it (KAL-1082).
  const shown = open && !openFiles;
  useEffect(() => {
    if (!asksDrives || !shown) return;
    let active = true;
    void Promise.resolve().then(() => driveConnections(createClient())).then((answer) => {
      if (!active || !answer) return;
      setDrives(answer);
      void loadFileBrowser().then(({ warmFileLists }) => warmFileLists(fileListsFor(userId), answer)).catch(() => {});
    }).catch(() => {});
    return () => { active = false; };
  }, [shown, asksDrives, userId]);

  // The files of the apps this account uses load as the window opens, so a
  // list is there before its row is pressed.
  const appNames = open && userId ? apps.join() : "";
  const loadApp = useCallback((name: OtherApp, again = false) => {
    if (!userId) return;
    const lists = fileListsFor(userId);
    const key = `apps/${name}${project ? `/${project.id}` : ""}`;
    const old = lists.get<OtherAppFile>(key);
    if (!again && old?.rows.length && Date.now() - old.at < LIST_FRESH) return;
    const mine = asked.current[name] = (asked.current[name] ?? 0) + 1;
    const put = (next: (rows: OtherAppFile[]) => AppList) => {
      if (asked.current[name] === mine) setLists((all) => ({ ...all, [name]: next(all[name]?.rows ?? old?.rows ?? []) }));
    };
    Promise.resolve().then(() => otherAppFiles(name, userId, project)).then((rows) => {
      put((before) => ({ rows: inPlace(before, rows), done: true }));
      lists.put(key, { rows });
    }, () => put((before) => ({ rows: before, done: true, failed: true })));
  }, [userId, project]);
  useEffect(() => {
    for (const name of appNames ? (appNames.split(",") as OtherApp[]) : []) loadApp(name);
  }, [appNames, loadApp]);

  function show(next: OtherApp | null) {
    setError("");
    setApp(next);
  }

  function changePaper(next: NewPaper) {
    setPaper(next);
    keepPaper(deviceStorage(), next);
  }

  /** Null when the file is in, else why it was refused. */
  async function picked(file: File, projectId = project?.id): Promise<string | null> {
    let refused: string | null = null;
    const refuse: Refused = (words) => {
      if (!live.current.open) return false;
      refused = words;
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
    if (refused === null && live.current.open) live.current.onClose();
    return refused;
  }

  async function importSurvey(entry: OtherAppFile) {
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

  // Its own words stay in it: a file refused there is said there.
  if (openFiles) return <FileBrowserWindow start={openFiles} userId={userId} intoName={project?.name} onPicked={(file) => picked(file)} onNotOpened={setError}
    onClose={() => { setOpenFiles(null); if (!sending) setError(""); }} />;

  if (openTemplates && open) return <PaperTemplatesDialog existingNames={existingNames} start={paper}
    onCreate={(file) => { setOpenTemplates(false); void picked(file); }}
    onClose={() => { setOpenTemplates(false); onClose(); }} />;

  const before = app ? kept.get<OtherAppFile>(listKey(app)) : null;
  const list: AppList | undefined = app ? lists[app] ?? (before?.rows.length ? { rows: before.rows, done: true } : undefined) : undefined;
  const rows = list?.rows ?? [];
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
                aria-haspopup={guest ? undefined : "dialog"} side={driveWord({ signedIn: !guest, connected: drives?.microsoft ?? null })}
                onClick={guest ? signIn : () => setOpenFiles("recent")} />}
              {offers("drive") && <ImportRow icon={<GoogleDriveLogo />} words="Google Drive" disabled={busy}
                aria-haspopup={guest ? undefined : "dialog"} side={driveWord({ signedIn: !guest, connected: drives?.google ?? null })}
                onClick={guest ? signIn : () => setOpenFiles("google")} />}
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
              {!list?.done && !rows.length && <WaitingRows words={`Loading ${app} files…`} />}
              {list?.failed && <div className="new-import__failed" role="status">
                <span>{`Your ${app} files could not be loaded${rows.length ? " again" : ""}.`}</span>
                <TryAgainButton className="new-import__button" onAgain={() => {
                  setLists((all) => ({ ...all, [app]: { rows } }));
                  loadApp(app, true);
                }} />
              </div>}
              {list?.done && !list.failed && !rows.length && <p>{emptyWords}</p>}
              {app === "Survey" && rows.some(({ path }) => path) && <p className="new-import__note">{SURVEY_PDF_ONLY}</p>}
              {rows.length > 0 && <ul>
                {rows.map((entry) => <li key={fileKey(entry)}>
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

/** Grey rows of the real size, for files this device never listed. */
function WaitingRows({ words }: { words: string }) {
  return <div role="status" aria-label={words}>
    {[62, 44, 70, 52, 38].map((width) => <div key={width} className="new-import__wait" aria-hidden="true"><i style={{ width: `${width}%` }} /></div>)}
  </div>;
}

/** One file of another app. The whole row imports it, when it can. */
function EntryRow({ entry, busy, importing, onImport }: { entry: OtherAppFile; busy: boolean; importing: boolean; onImport: () => void }) {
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
