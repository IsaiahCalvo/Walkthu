"use client";

import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/utils/supabase/client";
import {
  browseDrive,
  childFolder,
  connectMicrosoft,
  isDriveError,
  microsoftStatus,
  SAVE_FOLDER,
  saveToOneDrive,
  type DriveListing,
} from "@/lib/microsoft-drive";
import { MicrosoftCodeBox } from "./microsoft-code-box";

/** A folder in OneDrive, SharePoint or Teams, and the name it shows. */
export type DrivePlaceChoice = { folder: string; title: string };

type View =
  | { kind: "checking" }
  | { kind: "connect"; error?: string }
  | { kind: "connecting" }
  | { kind: "list"; listing: DriveListing }
  | { kind: "opening" }
  | { kind: "saving" }
  | { kind: "error"; error: string; reconnect?: boolean };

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
  onSaved,
  onClose,
}: {
  heading: string;
  defaultName: string;
  bytes: Uint8Array;
  onSaved: (saved: { name: string; webUrl: string | null; place: string }) => void;
  onClose: () => void;
}) {
  const ending = /\.[a-z0-9]+$/i.exec(defaultName)?.[0] ?? "";
  const [view, setView] = useState<View>({ kind: "checking" });
  const [trail, setTrail] = useState<DrivePlaceChoice[]>(() => [readSavePlace()]);
  const [name, setName] = useState(defaultName);
  const [link, setLink] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const here = trail[trail.length - 1]!;

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const open = useCallback(async (place: DrivePlaceChoice, nextTrail: (current: DrivePlaceChoice[]) => DrivePlaceChoice[]) => {
    setView({ kind: "opening" });
    const res = await browseDrive(createClient(), { folder: place.folder });
    if (isDriveError(res)) {
      setView({ kind: "error", error: res.error, reconnect: res.code === "reconnect" || res.code === "not_connected" });
      return;
    }
    setTrail(nextTrail);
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function connect() {
    setView({ kind: "connecting" });
    const result = await connectMicrosoft(createClient());
    if (!result.ok) setView({ kind: "connect", error: result.error });
    else void open(here, (current) => current);
  }

  function codeDone() {
    if (view.kind !== "connecting") void open(here, (current) => current);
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
    const fileName = savedFileName(name, ending);
    if (!fileName) {
      setNameError("Give the file a name.");
      return;
    }
    setNameError(null);
    setView({ kind: "saving" });
    const saved = await saveToOneDrive(createClient(), { name: fileName, bytes, folder: here.folder });
    if (isDriveError(saved)) {
      setView({ kind: "error", error: saved.error, reconnect: saved.code === "reconnect" || saved.code === "not_connected" });
      return;
    }
    keepSavePlace(here);
    onSaved({ ...saved, place: here.folder ? here.title : "OneDrive" });
    onCloseRef.current();
  }

  const listed = view.kind === "list";
  const row = "flex w-full items-center gap-3 border-b px-4 py-2.5 text-left text-[13px] hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)] active:transition-none";
  const quiet = "rounded-[2px] border px-3 text-[12px] hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)] active:transition-none";

  return createPortal(
    <div
      data-share-menu-dialog=""
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-[var(--scrim)] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className="flex max-h-[80vh] w-full max-w-[520px] flex-col overflow-hidden rounded-[2px] border"
        style={{ background: "var(--paper)", borderColor: "var(--rule)", color: "var(--ink)" }}
      >
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--rule)" }}>
          <div className="min-w-0">
            <p className="text-[15px] font-medium">{heading}</p>
            {email ? (
              <p className="truncate text-[12px]" style={{ color: "var(--ink-muted)" }}>
                {email}
              </p>
            ) : null}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="px-1 text-[20px] leading-none" style={{ color: "var(--ink-quiet)" }}>
            ×
          </button>
        </div>

        <label className="flex items-center gap-2 border-b px-4 py-2.5 text-[12px]" style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}>
          <span className="shrink-0">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="File name"
            aria-invalid={nameError ? true : undefined}
            className="min-w-0 flex-1 rounded-[2px] border px-2 py-1.5 text-[13px]"
            style={{ borderColor: "var(--rule-strong)", background: "var(--paper-deep)", color: "var(--ink)" }}
          />
        </label>
        {nameError ? (
          <p role="alert" className="px-4 pt-2 text-[12px]" style={{ color: "var(--danger-text)" }}>
            {nameError}
          </p>
        ) : null}

        {view.kind === "checking" || view.kind === "opening" || view.kind === "saving" ? (
          <p className="px-4 py-10 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
            {view.kind === "saving" ? "Saving…" : view.kind === "opening" ? "Opening…" : "Checking your Microsoft sign-in…"}
          </p>
        ) : null}

        {view.kind === "connecting" ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
              Say yes on the Microsoft page in the new tab. Walkthru finishes on its own.
            </p>
            <MicrosoftCodeBox onDone={codeDone} />
          </div>
        ) : null}

        {view.kind === "connect" ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
              Connect Microsoft once to your {SUITE_ACCOUNT_NAME}, and Walkthru can save to your files.
            </p>
            {view.error ? (
              <p role="alert" className="mt-3 text-[12px]" style={{ color: "var(--danger-text)" }}>
                {view.error}
              </p>
            ) : null}
            <button
              type="button"
              onClick={connect}
              className="mt-4 rounded-[2px] bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)] active:transition-none"
            >
              Connect Microsoft
            </button>
            <MicrosoftCodeBox onDone={codeDone} />
          </div>
        ) : null}

        {view.kind === "error" ? (
          <div className="px-4 py-8 text-center">
            <p role="alert" className="text-[13px]">
              {view.error}
            </p>
            <button
              type="button"
              onClick={() => (view.reconnect ? void connect() : void open(here, (current) => current))}
              className="mt-4 rounded-[2px] bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)] active:transition-none"
            >
              {view.reconnect ? "Connect Microsoft again" : "Back to the folder"}
            </button>
            {view.reconnect ? <MicrosoftCodeBox onDone={codeDone} /> : null}
          </div>
        ) : null}

        {listed ? (
          <>
            <div className="flex items-center gap-2 px-4 py-2 text-[12px]" style={{ color: "var(--ink-muted)" }}>
              {trail.length > 1 || here.folder ? (
                <button
                  type="button"
                  onClick={() =>
                    trail.length > 1
                      ? void open(trail[trail.length - 2]!, (current) => current.slice(0, -1))
                      : void open(TOP, () => [TOP])
                  }
                  className="cursor-pointer underline hover:text-[var(--ink)]"
                >
                  ← Back
                </button>
              ) : null}
              <span className="truncate">Save in {here.folder ? here.title : "OneDrive"}</span>
            </div>
            <div className="min-h-[120px] flex-1 overflow-y-auto border-t" style={{ borderColor: "var(--rule)" }}>
              {view.listing.places.map((p) => (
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
              {view.listing.folders.map((folderName) => {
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
              {!view.listing.places.length && !view.listing.folders.length ? (
                <p className="px-4 py-8 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
                  No folders here. The file goes in {here.folder ? here.title : "OneDrive"}.
                </p>
              ) : null}
            </div>
            <form
              className="flex gap-2 border-t px-4 py-2.5"
              style={{ borderColor: "var(--rule)" }}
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
                className="min-w-0 flex-1 rounded-[2px] border px-2 py-1.5 text-[13px]"
                style={{ borderColor: "var(--rule-strong)", background: "var(--paper-deep)", color: "var(--ink)" }}
              />
              <button type="submit" className={quiet} style={{ borderColor: "var(--rule-strong)" }}>
                Open
              </button>
            </form>
          </>
        ) : null}

        <div className="flex justify-end gap-2 border-t px-4 py-3" style={{ borderColor: "var(--rule)" }}>
          <button type="button" onClick={onClose} className={`${quiet} py-1.5`} style={{ borderColor: "var(--rule-strong)" }}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!listed}
            onClick={() => void save()}
            className="rounded-[2px] bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)] active:transition-none disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save here
          </button>
        </div>
      </div>
    </div>,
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
