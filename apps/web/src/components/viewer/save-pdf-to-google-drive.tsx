"use client";

import { useEffect, useRef, useState } from "react";
import { safeHttpsUrl } from "@/lib/safe-https-url";
import type { FloorRecord } from "@/lib/walkthroughs";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { createClient } from "@/utils/supabase/client";
import { GOOGLE_SAVE_FOLDER, GoogleDriveSaveError, saveToGoogleDrive } from "@/lib/google-drive";
import { connectDrive, driveConnectionStatus, isDriveError } from "@/lib/microsoft-drive";
import { openSignInTab } from "@/lib/sign-in-tab";
import { usePdfExport } from "./use-pdf-export";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

type State =
  | { kind: "idle" }
  | { kind: "busy"; text: string }
  | { kind: "error"; text: string }
  | { kind: "done"; name: string; webUrl: string | null };

/**
 * Save PDF to Google Drive (KAL-916): the same marked-up PDF as Download PDF,
 * saved in My Drive › Walkthru with the Google sign-in on the Kal Voe account
 * (the one Google Drive import uses). No Google sign-in yet: the consent tab
 * opens during the click, so the browser allows it.
 */
export function SavePdfToGoogleDrive({
  walkthroughId,
  floors,
  activeFloorId,
  title,
}: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
}) {
  const on = useWebFeatureOn("onedrive");
  const pdf = usePdfExport({ walkthroughId, floors, activeFloorId, title });
  const [state, setState] = useState<State>({ kind: "idle" });
  const connected = useRef<boolean | null>(null);
  const running = useRef(false);

  useEffect(() => {
    if (!on || !pdf.canExport) return;
    let active = true;
    // Only a guess for whether to open a sign-in tab on click, so any failure here is ignored.
    void (async () => driveConnectionStatus(createClient(), "google"))().then((status) => {
      if (active && !isDriveError(status)) connected.current = status.connected;
    }).catch(() => {});
    return () => { active = false; };
  }, [on, pdf.canExport]);

  if (!on || !pdf.canExport) return null;

  async function connect(tab: Window) {
    setState({ kind: "busy", text: "Finish signing in with Google…" });
    try {
      const result = await connectDrive(createClient(), "google", {
        tab,
      });
      if (!result.ok) throw new Error(result.error);
      connected.current = true;
    } finally {
      tab.close();
    }
  }

  async function save() {
    if (running.current) return;
    running.current = true;
    // Open during the click so the browser allows a sign-in tab.
    let tab = connected.current ? null : openSignInTab();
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
          await connect(tab);
          tab = null;
        }
      }
      setState({ kind: "busy", text: "Making the PDF…" });
      const built = await pdf.exportActiveFloor("build");
      if (!built) {
        // The export shows its own error, or the page changed under it.
        setState({ kind: "idle" });
        return;
      }
      setState({ kind: "busy", text: "Saving to Google Drive…" });
      const bytes = new Uint8Array(await built.blob.arrayBuffer());
      let saved;
      try {
        saved = await saveToGoogleDrive(createClient(), { bytes, name: built.fileName, contentType: "application/pdf" });
      } catch (error) {
        if (!(error instanceof GoogleDriveSaveError) || !error.code) throw error;
        // The sign-in ended since the status check: ask once more.
        connected.current = false;
        throw new Error("Google needs you to connect again. Press Save PDF to Google Drive once more.");
      }
      setState({ kind: "done", name: saved.name, webUrl: saved.webViewLink });
    } catch (error) {
      tab?.close();
      setState({ kind: "error", text: failureWords("Could not save to Google Drive. Try again.", error) });
    } finally {
      running.current = false;
    }
  }

  const busy = state.kind === "busy";
  const exportError = state.kind === "idle" && pdf.status === "error" ? pdf.error : null;
  const savedUrl = state.kind === "done" ? safeHttpsUrl(state.webUrl) : null;

  return (
    <div className="text-xs">
      <button
        type="button"
        role="menuitem"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void save()}
        className="menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress disabled:opacity-60"
      >
        <GoogleDriveIcon className="h-4 w-4 shrink-0" />
        Save PDF to Google Drive
      </button>
      {state.kind === "busy" ? <p className="px-2.5 pb-1 text-[var(--text-muted)]" role="status">{state.text}</p> : null}
      {state.kind === "error" || exportError ? (
        <p role="alert" className="px-2.5 pb-1 text-[var(--danger-text)]">
          {state.kind === "error" ? state.text : exportError}
        </p>
      ) : null}
      {state.kind === "done" ? (
        <p className="px-2.5 pb-1 text-[var(--text-muted)]" role="status">
          Saved in Google Drive › {GOOGLE_SAVE_FOLDER} as{" "}
          {savedUrl ? (
            <a href={savedUrl} target="_blank" rel="noreferrer" className="break-all underline">
              {state.name}
            </a>
          ) : (
            <span className="break-all">{state.name}</span>
          )}
        </p>
      ) : null}
    </div>
  );
}

/** A plain drive triangle in the menu's ink, as the cloud is for OneDrive (no Google colours). */
function GoogleDriveIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.5 3.5h7l6 10.5-3.5 6H6L2.5 14z" />
      <path d="M8.5 3.5 15 14.5H2.5M15.5 3.5 9 14.5M18 20l-3-5.5" />
    </svg>
  );
}
