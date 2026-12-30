"use client";

import { useEffect, useState } from "react";
import { buttonClass } from "@/components/dialog-look";
import { fetchJobFile } from "@/lib/suite/job-file";
import { makeProjectJobFile } from "@/lib/suite/project-job-file";
import { serverReached } from "@/lib/server-watch";
import { openWaitingTab } from "@/lib/waiting-tab";
import type { ProjectAsset, ProjectEntry } from "@/lib/suite/project-types";
import { suiteTransferUrl, uploadSuiteTransfer } from "@/lib/suite/suite-transfer";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { PlaceholderRows } from "./projects-panel-parts";
import { HomeDialog } from "./home-dialog";
import type { HomeToastInput } from "./home-toast";
import { readProjectWalks } from "./project-data";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

export type SendApp = "survey" | "plot";
export const APP_NAMES: Record<SendApp, string> = { survey: "Survey", plot: "Plot" };

async function makeOne(walkId: string) {
  const { blob, notSent, left } = await fetchJobFile(walkId);
  return { blob, warning: [notSent, left].filter(Boolean).join(" ") };
}

/** Sends one of a project's Walkthru documents to another app and opens it there. */
export function sendWalkTo(app: SendApp, projectId: string, walk: Pick<ProjectAsset, "id" | "name">, toast: (toast: HomeToastInput) => void) {
  return sendJob(app, projectId, walk, () => makeOne(walk.id), toast);
}

/** "Sending to…" gives way to what came of it. */
export const SEND_TOAST = "send";

/** Every document in the project as one job, as Survey's project page sends it. */
function sendWholeProject(app: SendApp, project: Pick<ProjectEntry, "id" | "name">, toast: (toast: HomeToastInput) => void) {
  return sendJob(app, project.id, project, () => makeProjectJobFile(project, makeOne), toast);
}

/**
 * Call it in the click: the tab is opened first, so the browser lets it
 * through. Answers false when it could not be sent.
 */
async function sendJob(
  app: SendApp,
  projectId: string,
  source: { id: string; name: string },
  make: () => Promise<{ blob: Blob; warning: string }>,
  toast: (toast: HomeToastInput) => void,
): Promise<boolean> {
  const name = APP_NAMES[app];
  // With no connection nothing goes out, so no tab comes up only to go again.
  const tab = serverReached() ? openWaitingTab(name, `Sending to ${name}…`) : null;
  try {
    const { blob, warning: left } = await make();
    const transfer = await uploadSuiteTransfer({
      projectId, targetApp: app, sourceId: source.id, title: source.name.trim().slice(0, 200) || "Walkthrough", blob,
    });
    const url = suiteTransferUrl(app, projectId, transfer);
    if (tab && !tab.closed) {
      tab.location.href = url;
      toast({ kind: left ? "warn" : "ok", text: left || `Sent to ${name}`, replaces: SEND_TOAST });
    } else {
      toast({
        kind: left ? "warn" : "ok", text: `Sent to ${name}.${left ? ` ${left}` : ""}`, duration: 10_000, replaces: SEND_TOAST,
        action: { label: `Open ${name}`, onClick: () => { window.open(url, "_blank", "noopener"); } },
      });
    }
    return true;
  } catch (error) {
    tab?.close();
    toast({ kind: "error", text: failureWords(`Could not send to ${name}.`, error), replaces: SEND_TOAST });
    return false;
  }
}

const WHOLE = "whole";

/** What to send, when a project holds more than one document: all of it, or one. */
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
      (found) => { if (live) { setWalks(found); setFailed(null); setPicked((was) => was ?? (found.length > 1 ? WHOLE : found[0]?.id ?? null)); } },
      (error: unknown) => { if (live) setFailed(failureWords("Could not load this project’s files.", error)); },
    );
    return () => { live = false; };
  }, [project.id, attempt]);
  const walk = walks?.find(({ id }) => id === picked);
  const whole = picked === WHOLE;
  const choices = walks && walks.length > 1 ? [{ id: WHOLE, name: "The whole project" }, ...walks] : walks ?? [];
  const send = async () => {
    if ((!walk && !whole) || busy) return;
    setBusy(true);
    if (await (walk ? sendWalkTo(app, project.id, walk, toast) : sendWholeProject(app, project, toast))) onClose();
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
          <button type="submit" className={buttonClass("primary")} disabled={busy || (!walk && !whole)} aria-busy={busy || undefined}>
            <BusyLabel busy={busy} doing="Sending…">Send</BusyLabel>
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
          <legend className="sr-only">What to send</legend>
          {choices.length ? choices.map(({ id, name }) => (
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
