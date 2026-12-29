"use client";

import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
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
import { ValueSelect } from "@/components/ui/value-select";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/utils/supabase/client";
import {
  browseDrive,
  SHAREPOINT_SITES,
  isSharePointDirectory,
  childFolder,
  connectMicrosoft,
  isDriveError,
  microsoftStatus,
  stopSaveWith,
  SAVE_FOLDER,
  saveToOneDrive,
  type DriveListing,
} from "@/lib/microsoft-drive";
import { DriveViews, placeInView, type DriveView } from "./drive-views";
import { MicrosoftCodeBox } from "./microsoft-code-box";
import { MicrosoftConnectStep } from "./microsoft-connect-step";
import { ClearSearch } from "@/components/clear-search";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

/** A folder in OneDrive, SharePoint or Teams, and the name it shows. */
export type DrivePlaceChoice = { folder: string; title: string };

type View =
  | { kind: "checking" }
  | { kind: "connect"; error?: string }
  | { kind: "connecting" }
  | { kind: "list"; listing: DriveListing }
  | { kind: "opening" }
  | { kind: "making" }
  | { kind: "saving" }
  // `failed` is the folder that could not be opened or saved in, if any.
  | { kind: "error"; error: string; reconnect?: boolean; failed?: string };

// The last folder saved to, on this device, so the next save starts there.
const PLACE_KEY = "walkthru:onedrive-save-place";
const START: DrivePlaceChoice = { folder: SAVE_FOLDER, title: SAVE_FOLDER };
const TOP: DrivePlaceChoice = { folder: "", title: "OneDrive" };

export function readSavePlace(): DrivePlaceChoice {
  try {
    const kept = JSON.parse(window.localStorage.getItem(PLACE_KEY) || "null") as Partial<DrivePlaceChoice> | null;
    if (kept && typeof kept.folder === "string" && typeof kept.title === "string") return { folder: kept.folder, title: kept.title };
  } catch {
    // Nothing kept, or a private window.
  }
  return START;
}

// A kept folder that has gone (deleted, or no longer shared) must not trap
// every later save there: the next save starts in Walkthru again.
function forgetSavePlace(folder: string): void {
  try {
    if (readSavePlace().folder === folder) window.localStorage.removeItem(PLACE_KEY);
  } catch {
    // A private window: nothing was kept.
  }
}

function keepSavePlace(place: DrivePlaceChoice): void {
  try {
    window.localStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    // A private window: the next save starts in Walkthru again.
  }
}

/** The name as typed, with the file's own ending put back if it was lost. */
export function savedFileName(typed: string, ending: string): string | null {
  const name = typed.replace(/[\\/:*?"<>|]/g, "-").trim();
  const hasEnding = Boolean(ending) && name.toLowerCase().endsWith(ending.toLowerCase());
  const stem = hasEnding ? name.slice(0, -ending.length) : name;
  if (!stem.replace(/\./g, "").trim()) return null;
  return hasEnding ? name : `${name}${ending}`;
}

/**
 * Save a file to a folder you pick in OneDrive, SharePoint or Teams, as
 * Survey's Save to OneDrive does (KAL-759). It opens where the last save
 * went (OneDrive › Walkthru the first time). A shared folder's link can be
 * pasted. On success it hands back where the file went and closes.
 */
export function OneDriveSaveDialog({
  heading,
  defaultName,
  bytes,
  makeFile,
  formats,
  saveFile,
  onSaved,
  onClose,
}: {
  heading: string;
  defaultName: string;
  bytes?: Uint8Array;
  /** The formats to pick from, each with the name its file starts as. */
  formats?: ReadonlyArray<{ value: string; label: string; name: string }>;
  /** Makes the picked format's bytes, once Save here is pressed. */
  makeFile?: (format: string) => Promise<Uint8Array>;
  saveFile?: (destination: { name: string; folder: string }) => Promise<{ name: string; webUrl: string | null } | { error: string; code?: string }>;
  onSaved: (saved: { name: string; webUrl: string | null; place: string }) => void;
  onClose: () => void;
}) {
  const [format, setFormat] = useState(formats?.[0]?.value ?? "");
  const [name, setName] = useState(defaultName);
  const startName = formats?.find(({ value }) => value === format)?.name ?? defaultName;
  const ending = /\.[a-z0-9]+$/i.exec(startName)?.[0] ?? "";
  const [view, setView] = useState<View>({ kind: "checking" });
  const [trail, setTrail] = useState<DrivePlaceChoice[]>(() => [readSavePlace()]);
  const [scope, setScope] = useState<DriveView>("all");
  const [filter, setFilter] = useState("");
  const [link, setLink] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const here = trail[trail.length - 1]!;
  /** `here` has been on screen: a place that asks to connect again can be left for it. */
  const [wasListed, setWasListed] = useState(false);

  const onCloseRef = useRef(onClose);
  // Closing the dialog, by Cancel, Escape or the scrim, stops a save under way.
  const saveAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => saveAbortRef.current?.abort(), []);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const open = useCallback(async (place: DrivePlaceChoice, nextTrail: (current: DrivePlaceChoice[]) => DrivePlaceChoice[], search?: string) => {
    setFilter("");
    setView({ kind: "opening" });
    const res = await browseDrive(createClient(), { folder: place.folder, ...(search === undefined ? {} : { search }) });
    if (isDriveError(res)) {
      const reconnect = res.code === "reconnect" || res.code === "not_connected";
      if (!reconnect) forgetSavePlace(place.folder);
      setView({ kind: "error", error: res.error, reconnect, failed: reconnect ? undefined : place.folder });
      return;
    }
    if (!place.folder) setScope((current) => current === "sites" ? "all" : current);
    setTrail(nextTrail);
    setWasListed(true);
    setView({ kind: "list", listing: res });
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const status = await microsoftStatus(createClient());
      if (!live) return;
      if (isDriveError(status)) {
        setView({ kind: "error", error: status.error });
        return;
      }
      setEmail(status.email);
      if (!status.connected) setView({ kind: "connect" });
      else void open(readSavePlace(), (current) => current);
    })();
    return () => {
      live = false;
    };
  }, [open]);

  // The newest press of Connect; an older one, or a closed dialog, stops waiting.
  const attempt = useRef(0);
  useEffect(() => () => {
    attempt.current += 1;
  }, []);

  async function connect() {
    const mine = (attempt.current += 1);
    setView({ kind: "connecting" });
    const result = await connectMicrosoft(createClient(), { cancelled: () => attempt.current !== mine });
    if (attempt.current !== mine) return;
    if (!result.ok) setView({ kind: "connect", error: result.error });
    else void open(here, (current) => current);
  }

  // A code typed here finished the sign-in, so stop waiting for the other tab.
  function codeDone() {
    attempt.current += 1;
    void open(here, (current) => current);
  }

  async function openLink(pasted: string) {
    setView({ kind: "opening" });
    const res = await browseDrive(createClient(), { folder: "", folderLink: pasted });
    if (isDriveError(res) || res.file) {
      const wrongKind = !isDriveError(res) || res.code === "not_pdf";
      setView({
        kind: "error",
        error: wrongKind ? "That link is to a file. Paste a link to a folder." : res.error,
        reconnect: isDriveError(res) && (res.code === "reconnect" || res.code === "not_connected"),
      });
      return;
    }
    setLink("");
    setTrail((current) => [...current, { folder: res.folder ?? "", title: res.name || "Shared folder" }]);
    setView({ kind: "list", listing: res });
  }

  async function save() {
    if (!canSaveHere) return;
    const fileName = savedFileName(name, ending);
    if (!fileName) {
      setNameError("Give the file a name.");
      return;
    }
    setNameError(null);
    const controller = new AbortController();
    saveAbortRef.current = controller;
    let file = bytes;
    if (makeFile) {
      setView({ kind: "making" });
      try {
        file = await makeFile(format);
      } catch (caught) {
        if (!controller.signal.aborted) {
          setView({ kind: "error", error: failureWords("Could not make the file. Try again.", caught) });
        }
        return;
      }
      if (controller.signal.aborted) return;
    }
    setView({ kind: "saving" });
    const destination = { name: fileName, folder: here.folder };
    if (file) stopSaveWith(file, controller.signal);
    const saved = saveFile
      ? await saveFile(destination)
      : file
        ? await saveToOneDrive(createClient(), { ...destination, bytes: file })
        : { error: "There is no file to save." };
    // Cancelled (or the dialog closed) while saving: say nothing more.
    if (controller.signal.aborted) return;
    if (isDriveError(saved)) {
      const gone = saved.code === "gone";
      if (gone) forgetSavePlace(here.folder);
      setView({
        kind: "error",
        error: saved.error,
        reconnect: saved.code === "reconnect" || saved.code === "not_connected",
        failed: gone ? here.folder : undefined,
      });
      return;
    }
    keepSavePlace(here);
    onSaved({ ...saved, place: here.folder ? here.title : "OneDrive" });
    onCloseRef.current();
  }

  const listed = view.kind === "list";
  const matches = (name: string) => name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
  const places = listed ? view.listing.places.filter((place) => matches(place.name) && (Boolean(here.folder) || placeInView(place, scope))) : [];
  const folders = listed && (here.folder || scope === "all" || scope === "mine") ? view.listing.folders.filter(matches) : [];
  const atSiteList = here.folder === SHAREPOINT_SITES;
  const canSaveHere = !isSharePointDirectory(here.folder) && (Boolean(here.folder) || scope === "all" || scope === "mine");
  // The folder to go back to is the one that failed: offer OneDrive's top instead.
  const stuck = view.kind === "error" && !view.reconnect && view.failed === here.folder && here.folder !== "";
  const row = "flex min-h-9 w-full cursor-pointer pointer-coarse:min-h-11 items-center gap-2.5 border-b px-[18px] text-left text-[13px] [&_svg]:h-3.5 [&_svg]:w-3.5";

  const asksToConnect = view.kind === "connect" || view.kind === "connecting";

  return createPortal(
    <DialogScrim
      // Escape and back close it as the topmost layer, never mid-save.
      onClose={() => onCloseRef.current()}
      busy={Boolean(saveFile) && view.kind === "saving"}
      data-share-menu-dialog=""
      className="z-[1000]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !(saveFile && view.kind === "saving")) onClose();
      }}
    >
      {/* One height while it shows folders, so nothing jumps between one and the
          next. The connect step is a short question, as in Survey. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className={`${DIALOG_CARD} flex flex-col ${asksToConnect ? "max-w-[420px]" : "h-[min(80vh,640px)] max-w-[480px]"}`}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <p className={DIALOG_TITLE}>{heading}</p>
            {email ? <p className={`${DIALOG_SUB} truncate`}>{email}</p> : null}
          </div>
          {saveFile && view.kind === "saving" ? null : <DialogCloseButton onClick={onClose} touchTarget />}
        </div>

        {formats && formats.length > 1 ? (
          <div className="px-[18px] pb-3">
            <span className={`${DIALOG_LABEL} mb-1.5 block`}>Format</span>
            <ValueSelect
              label="Format"
              value={format}
              options={formats}
              disabled={view.kind === "making" || view.kind === "saving"}
              onChange={(next) => {
                // A name you typed stays, with the new format's ending.
                const from = startName;
                const to = formats.find(({ value }) => value === next)?.name ?? from;
                const swap = (current: string) => current.replace(/\.[a-z0-9]+$/i, "") + (/\.[a-z0-9]+$/i.exec(to)?.[0] ?? "");
                setFormat(next);
                setName((current) => (current === from ? to : swap(current)));
              }}
              className="w-full"
            />
          </div>
        ) : null}
        <label className="block border-b border-[var(--rule)] px-[18px] pb-3">
          <span className={`${DIALOG_LABEL} mb-1.5 block`}>Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="File name"
            aria-invalid={nameError ? true : undefined}
            className={DIALOG_INPUT}
          />
        </label>
        {nameError ? (
          <p role="alert" className="px-[18px] pt-2 text-[12px]" style={{ color: "var(--danger-text)" }}>
            {nameError}
          </p>
        ) : null}

        {view.kind === "checking" || view.kind === "opening" || view.kind === "making" || view.kind === "saving" ? (
          <p className="my-auto px-[18px] py-10 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
            {view.kind === "saving" ? "Saving…" : view.kind === "making" ? "Making the file…" : view.kind === "opening" ? "Opening…" : "Checking your Microsoft sign-in…"}
          </p>
        ) : null}

        {view.kind === "connecting" || view.kind === "connect" ? (
          <MicrosoftConnectStep
            why={`Connect Microsoft once to your ${SUITE_ACCOUNT_NAME}, and Walkthru can save to your files.`}
            label={"Connect Microsoft"}
            waiting={view.kind === "connecting"}
            error={view.kind === "connect" ? view.error : undefined}
            onConnect={() => void connect()}
            onDone={codeDone}
          />
        ) : null}

        {view.kind === "error" ? (
          <div className="my-auto min-h-0 overflow-y-auto px-[18px] py-8 text-center">
            <p role="alert" className="text-[13px]">
              {view.error}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  view.reconnect ? void connect() : stuck ? void open(TOP, () => [TOP]) : void open(here, (current) => current)
                }
                className={buttonClass("primary", "md")}
              >
                {view.reconnect ? "Connect Microsoft again" : stuck ? "Back to OneDrive" : "Back to the folder"}
              </button>
              {view.reconnect && wasListed ? (
                <button type="button" onClick={() => void open(here, (current) => current)} className={buttonClass("ghost", "md")}>
                  Back to the folder
                </button>
              ) : null}
            </div>
            {view.reconnect ? <MicrosoftCodeBox onDone={codeDone} /> : null}
          </div>
        ) : null}

        {listed ? (
          <>
            <div className="flex min-h-9 items-center gap-2 px-[18px] py-1.5 text-[12px]" style={{ color: "var(--ink-muted)" }}>
              {trail.length > 1 || here.folder ? (
                <button
                  type="button"
                  onClick={() =>
                    trail.length > 1
                      ? void open(trail[trail.length - 2]!, (current) => current.slice(0, -1))
                      : void open(TOP, () => [TOP])
                  }
                  className={buttonClass("ghost", "xs")}
                >
                  Back
                </button>
              ) : null}
              <span className="truncate">{canSaveHere ? `Save in ${here.folder ? here.title : "OneDrive"}` : "Choose a folder or library"}</span>
            </div>
            {trail.length > 1 ? (
              <nav aria-label="Folder path" className="flex gap-1 overflow-x-auto whitespace-nowrap px-[18px] pb-2 text-xs">
                {trail.slice(0, -1).map((place, index) => (
                  <button key={place.folder} type="button" className="underline"
                    onClick={() => void open(place, (current) => current.slice(0, index + 1))}>
                    {place.title} <span aria-hidden="true">›</span>
                  </button>
                ))}
                <span aria-current="location">{here.title}</span>
              </nav>
            ) : null}
            {!here.folder || atSiteList ? <DriveViews view={atSiteList ? "sites" : scope} onChange={(next) => {
              setScope(next);
              setFilter("");
              if (next === "sites") {
                const sites = { folder: SHAREPOINT_SITES, title: "SharePoint Sites" };
                void open(sites, () => [TOP, sites]);
              } else if (atSiteList) void open(TOP, () => [TOP]);
            }} /> : null}
            <form className="flex gap-2 px-[18px] pb-2" onSubmit={(event) => {
              event.preventDefault();
              if (atSiteList) void open(here, (current) => current, filter.trim());
            }}>
              <input value={filter} onChange={(event) => setFilter(event.target.value)}
                aria-label="Filter folders and sites" placeholder="Filter folders and sites"
                className={`${DIALOG_INPUT} flex-1`} />
              {atSiteList ? <button type="submit" className={buttonClass("ghost", "xs")}>Search sites</button> : null}
            </form>
            <div className="min-h-[120px] flex-1 overflow-y-auto border-t" style={{ borderColor: "var(--rule)" }}>
              {places.map((p) => (
                <button
                  key={p.folder}
                  type="button"
                  className={row}
                  style={{ borderColor: "var(--rule)" }}
                  onClick={() => void open({ folder: p.folder, title: p.name }, (current) => [...current, { folder: p.folder, title: p.name }])}
                >
                  <LinkIcon />
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
              {folders.map((folderName) => {
                const next = { folder: childFolder(here.folder, folderName), title: folderName };
                return (
                  <button
                    key={folderName}
                    type="button"
                    className={row}
                    style={{ borderColor: "var(--rule)" }}
                    onClick={() => void open(next, (current) => [...current, next])}
                  >
                    <FolderIcon />
                    <span className="truncate">{folderName}</span>
                  </button>
                );
              })}
              {!places.length && !folders.length ? (
                <div className="px-[18px] py-8 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
                  {filter ? "No matches in this location." : canSaveHere ? `No folders here. The file goes in ${here.folder ? here.title : "OneDrive"}.` : scope === "sites" ? "Paste a SharePoint or Teams folder link to save there." : "No locations here."}
                  <ClearSearch query={filter} onClear={() => setFilter("")} center />
                </div>
              ) : null}
            </div>

          </>
        ) : null}
        {listed || (view.kind === "error" && !view.reconnect) ? (
            <form
              className="flex gap-[5px] border-t border-[var(--rule)] px-[18px] py-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                const pasted = link.trim();
                if (pasted) void openLink(pasted);
              }}
            >
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="Or paste a SharePoint or Teams folder link"
                aria-label="SharePoint or Teams folder link"
                className={`${DIALOG_INPUT} flex-1`}
              />
              <button type="submit" className={buttonClass("ghost", "md")}>
                Open
              </button>
            </form>
        ) : null}

        <div className={DIALOG_FOOT}>
          <button type="button" onClick={onClose} disabled={Boolean(saveFile && view.kind === "saving")} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!listed || !canSaveHere}
            onClick={() => void save()}
            className={buttonClass("primary")}
          >
            Save here
          </button>
        </div>
      </div>
    </DialogScrim>,
    document.body,
  );
}

function LineIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ color: "var(--ink-muted)" }}
    >
      {children}
    </svg>
  );
}

function FolderIcon() {
  return (
    <LineIcon>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </LineIcon>
  );
}

function LinkIcon() {
  return (
    <LineIcon>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </LineIcon>
  );
}
