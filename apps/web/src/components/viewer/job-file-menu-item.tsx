"use client";

import { useState } from "react";
import { Spinner } from "@/components/spinner";
import { sendWorkFirst } from "@/lib/send-work-first";
import { KVJOB_MEDIA_LEFT_OUT_HEADER, mediaLeftOutWarning } from "@/lib/suite/kvjob-media-left-out";
import { KVJOB_NODES_LEFT_OUT_HEADER, nodesLeftOutWarning } from "@/lib/suite/kvjob-nodes-left-out";
import { fileNameFrom, saveBlob } from "./export-download";
import { PackageRowIcon, SHARE_MENU_ROW } from "./share-menu-icons";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

export type JobFile = { blob: Blob; name: string; warning: string };

/**
 * The walk's job file (.kvjob), made from what the server has once this
 * device's own work has gone up, and what it left out.
 */
export async function makeJobFile(walkthroughId: string, title: string): Promise<JobFile> {
  const notSent = await sendWorkFirst(walkthroughId);
  const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/kvjob`, { cache: "no-store" });
  if (!response.ok) throw new Error(response.status === 401 ? "Sign in, then try again." : "Could not make the job file.");
  return {
    // Rebuild the bytes as this realm's Blob: some runtimes (Node 22 under
    // jsdom) hand back a Blob from another realm that fails Blob checks.
    blob: new Blob([await response.arrayBuffer()], { type: response.headers.get("content-type") ?? "" }),
    name: fileNameFrom(response.headers.get("content-disposition")) ?? `${title.trim() || "Walkthrough"}.kvjob`,
    warning: [
      notSent,
      nodesLeftOutWarning(response.headers.get(KVJOB_NODES_LEFT_OUT_HEADER)),
      mediaLeftOutWarning(response.headers.get(KVJOB_MEDIA_LEFT_OUT_HEADER)),
    ].filter(Boolean).join(" "),
  };
}

/** Download job file (.kvjob): the Share menu's last row, for a move with no internet. */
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
      const made = await makeJobFile(walkthroughId, title);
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
        Download job file (.kvjob)
      </button>
      {error ? <p role="alert" className="px-2.5 pb-1 text-[var(--danger-text)]">{error}</p> : null}
      {warning ? <p role="status" data-testid="job-file-warning" className="px-2.5 pb-1 text-[var(--warn)]">{warning}</p> : null}
    </div>
  );
}
