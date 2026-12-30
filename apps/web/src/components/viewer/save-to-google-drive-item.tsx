"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_LABEL,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { Spinner } from "@/components/spinner";
import { ValueSelect } from "@/components/ui/value-select";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { WalkFileFormat } from "@/lib/walk-file-formats";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { createClient } from "@/utils/supabase/client";
import { GOOGLE_SAVE_FOLDER, GoogleDriveSaveError, saveToGoogleDrive } from "@/lib/google-drive";
import { connectDrive, driveConnectionStatus, isDriveError } from "@/lib/microsoft-drive";
import { openSignInTab } from "@/lib/sign-in-tab";
import { showSavedToast } from "./saved-to-drive-toast";
import { DriveUploadRowIcon, SHARE_MENU_ROW } from "./share-menu-icons";
import { useWalkFiles } from "./use-walk-files";
import { walkFileNames } from "./walk-file-names";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

type State = { kind: "idle" } | { kind: "busy"; text: string } | { kind: "error"; text: string };

/**
 * Save to Google Drive… (KAL-916): one row and one window that asks for the
 * format, then saves in My Drive › Walkthru with the Google sign-in on the
 * Kal Voe account (the one Google Drive import uses). No Google sign-in yet:
 * the consent tab opens during the press on Save, so the browser allows it.
 */
export function SaveToGoogleDriveItem({ walkthroughId, floors, activeFloorId, title, onDone }: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  /** The file is saved: the menu closes, as after every other export. */
  onDone?: () => void;
}) {
  const on = useCloudFilesOn();
  const files = useWalkFiles({ walkthroughId, floors, activeFloorId, title });
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<WalkFileFormat>(files.formats[0]!.value);
  const [state, setState] = useState<State>({ kind: "idle" });
  const connected = useRef<boolean | null>(null);
  const running = useRef<{ stop: AbortController; tab: Window | null } | null>(null);

  useEffect(() => {
    if (!on) return;
    let active = true;
    // Only a guess for whether to open a sign-in tab on click, so any failure here is ignored.
    void (async () => driveConnectionStatus(createClient(), "google"))().then((status) => {
      if (active && !isDriveError(status)) connected.current = status.connected;
    }).catch(() => {});
    return () => { active = false; };
  }, [on]);

  if (!on) return null;

  async function connect(tab: Window, signal: AbortSignal) {
    setState({ kind: "busy", text: "Finish signing in with Google…" });
    try {
      const result = await connectDrive(createClient(), "google", { tab, cancelled: () => signal.aborted });
      signal.throwIfAborted();
      if (!result.ok) throw new Error(result.error);
      connected.current = true;
    } finally {
      tab.close();
    }
  }

  async function save() {
    if (running.current) return;
    const run = { stop: new AbortController(), tab: null as Window | null };
    const { signal } = run.stop;
    running.current = run;
    // Open during the click so the browser allows a sign-in tab.
    let tab = connected.current ? null : openSignInTab("Google");
    run.tab = tab;
    const blocked = !tab && connected.current === false;
    try {
      if (blocked) throw new Error("Your browser stopped the Google sign-in tab. Allow pop-ups for Walkthru, then try again.");
      if (tab) {
        const status = await driveConnectionStatus(createClient(), "google");
        if (!isDriveError(status) && status.connected) {
          connected.current = true;
          tab.close();
          tab = null;
        } else {
          await connect(tab, signal);
          tab = null;
        }
      }
      setState({ kind: "busy", text: "Making the file…" });
      signal.throwIfAborted();
      const file = await files.make(format);
      signal.throwIfAborted();
      setState({ kind: "busy", text: "Saving to Google Drive…" });
      let made;
      try {
        made = await saveToGoogleDrive(createClient(), { ...file, signal });
      } catch (error) {
        if (!(error instanceof GoogleDriveSaveError) || !error.code) throw error;
        // The sign-in ended since the status check: ask once more.
        connected.current = false;
        throw new Error("Google needs you to connect again. Press Save once more.");
      }
      showSavedToast(made.name, "Google Drive", GOOGLE_SAVE_FOLDER, made.webViewLink);
      setState({ kind: "idle" });
      setOpen(false);
      onDone?.();
    } catch (error) {
      tab?.close();
      if (signal.aborted) return;
      setState({ kind: "error", text: failureWords("Could not save to Google Drive. Try again.", error) });
    } finally {
      if (running.current === run) running.current = null;
    }
  }

  const busy = state.kind === "busy";
  // Cancel stops a sign-in or an upload that is under way, as for OneDrive.
  const close = () => {
    running.current?.stop.abort();
    running.current?.tab?.close();
    running.current = null;
    setState({ kind: "idle" });
    setOpen(false);
  };

  return (
    <div className="text-xs">
      <button type="button" role="menuitem" className={SHARE_MENU_ROW}
        onClick={() => {
          setState({ kind: "idle" });
          setOpen(true);
        }}>
        <DriveUploadRowIcon />
        Save to Google Drive…
      </button>
      {open ? createPortal(
        <DialogScrim onClose={close} data-share-menu-dialog="" className="z-[1000]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}>
          <div role="dialog" aria-modal="true" aria-label="Save to Google Drive" className={`${DIALOG_CARD} max-w-[420px]`}>
            <div className={DIALOG_HEAD}>
              <div className="min-w-0">
                <p className={DIALOG_TITLE}>Save to Google Drive</p>
                <p className={`${DIALOG_SUB} break-all`}>
                  {walkFileNames(floors, title)[format]} goes in My Drive › {GOOGLE_SAVE_FOLDER}.
                </p>
              </div>
              <DialogCloseButton onClick={close} touchTarget />
            </div>
            <div className={DIALOG_BODY}>
              <span className={`${DIALOG_LABEL} mb-1.5 block`}>Format</span>
              <ValueSelect label="Format" value={format} options={files.formats} disabled={busy} onChange={(next) => { setFormat(next); setState({ kind: "idle" }); }} className="w-full" />
              {state.kind === "error" ? (
                <p role="alert" className="mt-3 text-[13px] text-[var(--danger-text)]">{state.text}</p>
              ) : null}
            </div>
            <div className={DIALOG_FOOT}>
              {state.kind === "busy" ? (
                <span role="status" className="mr-auto inline-flex items-center gap-2 text-[13px] text-[var(--ink-soft)]"><Spinner /> {state.text}</span>
              ) : null}
              <button type="button" className={buttonClass("ghost")} onClick={close}>Cancel</button>
              <button type="button" className={buttonClass("primary")} disabled={busy} onClick={() => void save()}>Save</button>
            </div>
          </div>
        </DialogScrim>,
        document.body,
      ) : null}
    </div>
  );
}
