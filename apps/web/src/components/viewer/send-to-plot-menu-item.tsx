"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/spinner";
import { BUTTON } from "@/components/upload/home/home-control-classes";
import { KVJOB_MEDIA_LEFT_OUT_HEADER, mediaLeftOutWarning } from "@/lib/suite/kvjob-media-left-out";
import { KVJOB_NODES_LEFT_OUT_HEADER, nodesLeftOutWarning } from "@/lib/suite/kvjob-nodes-left-out";
import { createSuiteProject, linkProjectWalk } from "@/lib/suite/project-client";
import type { ProjectList } from "@/lib/suite/project-types";
import { suiteTransferUrl, uploadSuiteTransfer } from "@/lib/suite/suite-transfer";
import { fileNameFrom, saveBlob } from "./export-download";
import { DownloadRowIcon, SendToPlotIcon, SendToSurveyIcon } from "./share-menu-icons";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

export { fileNameFrom } from "./export-download";

const ROW = "menu-row flex h-[var(--menu-item-h)] w-full items-center rounded-[4px] text-left text-[var(--ink)] disabled:cursor-progress";
type Target = "plot" | "survey";

export function SendToPlotMenuItem({ walkthroughId, title, onDone, initialTarget }: {
  walkthroughId: string;
  title: string;
  onDone?: () => void;
  initialTarget?: Target;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const [projects, setProjects] = useState<ProjectList | null>(null);
  const [projectId, setProjectId] = useState("");
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [openUrl, setOpenUrl] = useState("");
  const download = useRef<{ blob: Blob; name: string; warning: string } | null>(null);
  const editable = projects?.projects.filter(({ role }) => role === "editor" || role === "owner") ?? [];

  const loadProjects = useCallback(async (app: Target, offset = 0) => {
    setTarget(app);
    setError("");
    setOpenUrl("");
    setBusy(true);
    try {
      const response = await fetch(`/api/suite/projects?${new URLSearchParams({
        walk: walkthroughId, offset: String(offset),
      })}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load projects. You can still save a local job file.");
      const result = await response.json() as ProjectList;
      setProjects(result);
      setProjectId(result.projects.some(({ id, role }) =>
        result.linkedProjectId === id && role !== "viewer") ? result.linkedProjectId ?? "" : "");
    } catch (error) {
      setError(failureWords("Could not load projects.", error));
    } finally {
      setBusy(false);
    }
  }, [walkthroughId]);

  useEffect(() => {
    if (initialTarget) void Promise.resolve().then(() => loadProjects(initialTarget));
  }, [initialTarget, loadProjects]);

  async function send(app: Target | null) {
    // Reserve the tab during the click so browsers allow navigation after the upload.
    const tab = app ? window.open("about:blank", "_blank") : null;
    if (tab) tab.opener = null;
    setBusy(true);
    setError("");
    setWarning("");
    setOpenUrl("");
    try {
      if (app || !download.current) {
        const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/kvjob`, { cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 401 ? "Sign in, then try again." : "Could not make the job file.");
        download.current = {
          // Rebuild the bytes as this realm's Blob: some runtimes (Node 22 under
          // jsdom) hand back a Blob from another realm that fails Blob checks.
          blob: new Blob([await response.arrayBuffer()], { type: response.headers.get("content-type") ?? "" }),
          name: fileNameFrom(response.headers.get("content-disposition")) ?? `${title.trim() || "Walkthrough"}.kvjob`,
          warning: [
            nodesLeftOutWarning(response.headers.get(KVJOB_NODES_LEFT_OUT_HEADER)),
            mediaLeftOutWarning(response.headers.get(KVJOB_MEDIA_LEFT_OUT_HEADER)),
          ].filter(Boolean).join(" "),
        };
      }
      const { blob, name, warning } = download.current;
      if (app) {
        let selectedId = projectId;
        if (selectedId === "new") {
          const project = await createSuiteProject(newName);
          selectedId = project.id;
          setProjects((current) => current && ({ ...current, projects: [project, ...current.projects] }));
          setProjectId(project.id);
        }
        await linkProjectWalk(selectedId, walkthroughId);
        const transfer = await uploadSuiteTransfer({
          projectId: selectedId, targetApp: app, title: title.trim().slice(0, 200) || "Walkthrough",
          blob, sourceId: walkthroughId,
        });
        const url = suiteTransferUrl(app, selectedId, transfer);
        if (tab && !tab.closed) tab.location.href = url;
        else setOpenUrl(url);
        if (!warning && tab && !tab.closed) onDone?.();
      } else {
        saveBlob(blob, name);
        if (!warning) onDone?.();
      }
      setWarning(warning);
    } catch (error) {
      tab?.close();
      setError(failureWords("Could not send the job file. You can download a local copy.", error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col text-xs">
      <button type="button" role="menuitem" className={ROW} disabled={busy} data-testid="send-to-plot"
        onClick={() => void loadProjects("plot")}><SendToPlotIcon />Send to Plot</button>
      <button type="button" role="menuitem" className={ROW} disabled={busy}
        onClick={() => void loadProjects("survey")}><SendToSurveyIcon />Send to Survey</button>
      {target && projects ? (
        <div className="flex flex-col gap-2 px-2.5 py-2">
          <label className="flex flex-col gap-1">
            Project
            <select className="min-w-0 bg-[var(--bg-elev-2)] p-1.5" value={projectId} disabled={busy}
              onChange={(event) => setProjectId(event.target.value)}>
              <option value="">Choose a project</option>
              {editable.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              <option value="new">New project…</option>
            </select>
          </label>
          {projects.previousOffset !== null || projects.nextOffset !== null ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={BUTTON} disabled={busy || projects.previousOffset === null}
                onClick={() => void loadProjects(target, projects.previousOffset ?? 0)}>Previous</button>
              <button type="button" className={BUTTON} disabled={busy || projects.nextOffset === null}
                onClick={() => void loadProjects(target, projects.nextOffset ?? 0)}>Next</button>
            </div>
          ) : null}
          {projectId === "new" ? (
            <label className="flex flex-col gap-1">
              Project name
              <input className="min-w-0 bg-[var(--bg-elev-2)] p-1.5" maxLength={200} value={newName}
                disabled={busy} onChange={(event) => setNewName(event.target.value)} />
            </label>
          ) : null}
          <button className={BUTTON} type="button" disabled={busy || !projectId || (projectId === "new" && !newName.trim())}
            onClick={() => void send(target)}>{target === "plot" ? "Send and open Plot" : "Send and open Survey"}</button>
        </div>
      ) : null}
      <button type="button" role="menuitem" className={ROW} disabled={busy}
        onClick={() => void send(null)}><DownloadRowIcon />Download job file (.kvjob)</button>
      {busy ? <p role="status" className="flex items-center gap-2 px-2.5"><Spinner />Working…</p> : null}
      {openUrl ? <a className={BUTTON} href={openUrl} target="_blank" rel="noreferrer">Open transferred job</a> : null}
      {error ? <p role="alert" className="px-2.5 pb-1 text-[var(--danger-text)]">{error}</p> : null}
      {warning ? <p role="status" data-testid="send-to-plot-warning" className="px-2.5 pb-1 text-[var(--warn)]">{warning}</p> : null}
    </div>
  );
}
