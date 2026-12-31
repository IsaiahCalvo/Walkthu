"use client";

import { useState } from "react";
import { Spinner } from "@/components/spinner";
import { fetchJobFile } from "@/lib/suite/job-file";
import { saveBlob } from "./export-download";
import { PackageRowIcon, SHARE_MENU_ROW, ShareRowWords } from "./share-menu-icons";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

export type JobFile = { blob: Blob; name: string; warning: string };

/**
 * The walk's job file (.kvjob), made once this device's own work has gone up
 * (with no connection, from the copy kept here), and what it left out.
 */
export async function makeJobFile(walkthroughId: string, title: string, wholeCopy = false): Promise<JobFile> {
  const { blob, name, left, notSent } = await fetchJobFile(walkthroughId, wholeCopy);
  return {
    blob,
    name: name ?? `${title.trim() || "Walkthrough"}.kvjob`,
    warning: [notSent, left].filter(Boolean).join(" "),
  };
}

/** On a phone the menu's last row ends at its foot: bring the words under it into view. */
const showSelf = (words: HTMLElement | null) => words?.scrollIntoView?.({ block: "nearest" });

/** Save a copy of this document: the Share menu's last row, one .kvjob file that opens again in Walkthru, and in Survey and Plot with no internet. */
export function JobFileMenuItem({ walkthroughId, title, onDone }: {
  walkthroughId: string;
  title: string;
  onDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    setWarning("");
    try {
      const made = await makeJobFile(walkthroughId, title, true);
      saveBlob(made.blob, made.name);
      setWarning(made.warning);
      if (!made.warning) onDone?.();
    } catch (caught) {
      setError(failureWords("Could not make the job file.", caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col text-xs">
      <button type="button" role="menuitem" className={SHARE_MENU_ROW} disabled={busy} aria-busy={busy} onClick={() => void download()}>
        {busy ? <Spinner className="shrink-0" /> : <PackageRowIcon />}
        <ShareRowWords words="Save a copy of this document" />
      </button>
      {error ? <p ref={showSelf} role="alert" className="scroll-mb-3 px-2.5 pb-1 text-[var(--danger-text)]">{error}</p> : null}
      {warning ? <p ref={showSelf} role="status" data-testid="job-file-warning" className="scroll-mb-3 px-2.5 pb-1 text-[var(--warn)]">{warning}</p> : null}
    </div>
  );
}
