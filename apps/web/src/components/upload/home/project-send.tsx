"use client";

import { useEffect, useState } from "react";
import { buttonClass } from "@/components/dialog-look";
import { Spinner } from "@/components/spinner";
import { KVJOB_MEDIA_LEFT_OUT_HEADER, mediaLeftOutWarning } from "@/lib/suite/kvjob-media-left-out";
import { KVJOB_NODES_LEFT_OUT_HEADER, nodesLeftOutWarning } from "@/lib/suite/kvjob-nodes-left-out";
import type { ProjectAsset, ProjectEntry } from "@/lib/suite/project-types";
import { suiteTransferUrl, uploadSuiteTransfer } from "@/lib/suite/suite-transfer";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { PlaceholderRows } from "./projects-panel-parts";
import { HomeDialog } from "./home-dialog";
import type { HomeToastInput } from "./home-toast";
import { readProjectWalks } from "./project-data";

export type SendApp = "survey" | "plot";
export const APP_NAMES: Record<SendApp, string> = { survey: "Survey", plot: "Plot" };

/**
 * Sends one of a project's Walkthru documents to another app and opens it
 * there. Call it in the click: the tab is opened first, so the browser lets
 * it through. Answers false when it could not be sent.
 */
export async function sendWalkTo(app: SendApp, projectId: string, walk: Pick<ProjectAsset, "id" | "name">, toast: (toast: HomeToastInput) => void): Promise<boolean> {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  const name = APP_NAMES[app];
  try {
    const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walk.id)}/kvjob`, { cache: "no-store" });
    if (!response.ok) throw new Error(response.status === 401 ? "Sign in, then try again." : "Could not make the job file.");
    const transfer = await uploadSuiteTransfer({
      projectId, targetApp: app, sourceId: walk.id, title: walk.name.trim().slice(0, 200) || "Walkthrough",
      blob: new Blob([await response.arrayBuffer()], { type: response.headers.get("content-type") ?? "" }),
    });
    const url = suiteTransferUrl(app, projectId, transfer);
    const left = [
      nodesLeftOutWarning(response.headers.get(KVJOB_NODES_LEFT_OUT_HEADER)),
      mediaLeftOutWarning(response.headers.get(KVJOB_MEDIA_LEFT_OUT_HEADER)),
    ].filter(Boolean).join(" ");
    if (tab && !tab.closed) {
      tab.location.href = url;
      toast({ kind: left ? "warn" : "ok", text: left || `Sent to ${name}` });
    } else {
      toast({
        kind: left ? "warn" : "ok", text: `Sent to ${name}.${left ? ` ${left}` : ""}`, duration: 10_000,
        action: { label: `Open ${name}`, onClick: () => { window.open(url, "_blank", "noopener"); } },
      });
    }
    return true;
  } catch (error) {
    tab?.close();
    toast({ kind: "error", text: failureWords(`Could not send to ${name}.`, error) });
    return false;
  }
}

/** Which of a project's documents to send, when it holds more than one. */
export function SendProjectDialog({ project, app, toast, onClose }: {
  project: ProjectEntry;
  app: SendApp;
  toast: (toast: HomeToastInput) => void;
  onClose: () => void;
}) {
  const [walks, setWalks] = useState<readonly ProjectAsset[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    readProjectWalks(project.id).then(
      (found) => { if (live) { setWalks(found); setFailed(null); setPicked((was) => was ?? found[0]?.id ?? null); } },
      (error: unknown) => { if (live) setFailed(failureWords("Could not load this project’s files.", error)); },
    );
    return () => { live = false; };
  }, [project.id, attempt]);
  const walk = walks?.find(({ id }) => id === picked);
  const send = async () => {
    if (!walk || busy) return;
    setBusy(true);
    if (await sendWalkTo(app, project.id, walk, toast)) onClose();
    else setBusy(false);
  };
  return (
    <HomeDialog
      title={`Send to ${APP_NAMES[app]}`}
      sub={project.name}
      width={440}
      busy={busy}
      onClose={onClose}
      onSubmit={() => void send()}
      footer={
        <>
          <button type="button" className={buttonClass("ghost")} disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className={buttonClass("primary")} disabled={busy || !walk} aria-busy={busy || undefined}>
            {busy ? <Spinner size={11} /> : null}{busy ? "Sending…" : "Send document"}
          </button>
        </>
      }
    >
      {failed && !walks ? (
        <div role="alert" className="flex items-center gap-3 text-[12px] text-[var(--ink-muted)]">
          <p>{failed}</p>
          <button type="button" className={buttonClass("ghost")} onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div>
      ) : !walks ? <PlaceholderRows count={3} rowClass="flex h-9 items-center" label="Loading files…" /> : (
        <fieldset className="grid gap-0.5" disabled={busy}>
          <legend className="sr-only">Document to send</legend>
          {walks.length ? walks.map(({ id, name }) => (
            <label key={id} className={`flex min-h-9 cursor-pointer items-center gap-2.5 rounded-[6px] px-2 text-[13px] pointer-coarse:min-h-11 ${id === picked ? "bg-[var(--bg-elev-3)]" : "hover:bg-[var(--bg-elev-2)]"}`}>
              <input type="radio" name="send-document" className="accent-[var(--accent)]" checked={id === picked} onChange={() => setPicked(id)} />
              <span className="min-w-0 flex-1 truncate" data-tip={name}>{name}</span>
            </label>
          )) : <p className="text-[12px] text-[var(--ink-muted)]">No Walkthru documents in this project yet.</p>}
        </fieldset>
      )}
    </HomeDialog>
  );
}
