"use client";

import { TryAgainButton } from "@/components/try-again-button";
import Link from "next/link";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { webReleaseChannel } from "@/lib/release-channel";
import { plotAppUrl, surveyAppUrl } from "@/lib/suite-apps";
import { importHref } from "@/lib/suite/import-link";
import { isLooseSurveyDocuments, type ProjectAsset, type ProjectEntry } from "@/lib/suite/project-types";
import { CARD_BUTTON, LABEL, PAGE_COUNT, buttonClass } from "./home-control-classes";
import { HomeIcon } from "./home-icons";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

export type AppFile = ProjectAsset & {
  /** Sent here from the other app and not listed there: it only imports. */
  sent?: boolean;
};

const VIEWER_CANNOT_IMPORT = "Viewers can look but not change this project";
const PLOT_NOT_ONLINE = "This job’s file is not online. Open it in Plot to export it.";
const BUTTON = `${buttonClass("ghost")} ${CARD_BUTTON} aria-disabled:cursor-not-allowed aria-disabled:text-[var(--disabled-ink)] aria-disabled:hover:bg-transparent!`;

/**
 * Another app's files on a project's Files tab, in Survey's rows
 * (ProjectAppFiles.jsx): "Survey documents" and "Plot drawings", every time,
 * also when there are none. Survey and Plot draw the same rows, so a size
 * changed here changes there too.
 */
/** Survey keeps marks and comments apart from the PDF, so an import here has none. */
export const SURVEY_PDF_ONLY = "This brings the PDF without its Survey marks and comments. To bring marks too, use Send to Walkthru in Survey.";

export function ProjectAppFiles({
  app, title, files, total, searching = false, project, importing, importError, onImport, onExplain, selectedId = null, nothing, sentFiles = "ready", onRetrySent,
}: {
  app: "Survey" | "Plot";
  title: string;
  /** The rows to show, and how many there are before the search. */
  files: readonly AppFile[];
  total: number;
  searching?: boolean;
  project: ProjectEntry;
  /** The id being brought in now. */
  importing?: string | null;
  importError?: { id: string; error: unknown } | null;
  /** Brings a Survey PDF in on this page; everything else has its own page. */
  onImport?: (file: AppFile) => void;
  onExplain: (reason: string) => void;
  /** The file a link named (?doc=), in the selected fill. */
  selectedId?: string | null;
  nothing?: string;
  /** The files sent here from this app are read on their own. */
  sentFiles?: "loading" | "failed" | "ready";
  onRetrySent?: () => void;
}) {
  const plural = title.toLowerCase().replace(app.toLowerCase(), app);
  return (
    <section aria-label={title} className="@container min-w-0">
      <h3 className={`mb-1 flex h-7 items-center gap-1.5 ${LABEL} phone:text-[13px]`}>
        {title}
        {files.length || sentFiles === "ready" ? <span className="font-normal tabular-nums">{files.length}</span> : null}
      </h3>
      {onImport && project.role !== "viewer" && files.some(({ sent }) => !sent) ? <p className="mb-1 text-[12px] leading-[1.4] text-[var(--ink-soft)]">{SURVEY_PDF_ONLY}</p> : null}
      {files.length ? (
        <ul className="phone:-mx-2.5">
          {files.map((file) => (
            <AppFileRow
              key={file.id}
              app={app}
              file={file}
              project={project}
              selected={file.id === selectedId}
              busy={Boolean(importing)}
              importing={importing === file.id}
              error={importError?.id === file.id ? importError.error : null}
              onImport={onImport}
              onExplain={onExplain}
            />
          ))}
        </ul>
      ) : null}
      {sentFiles === "failed" ? (
        <div role="alert" className={`flex min-h-11 items-center gap-3 px-2.5 py-1 phone:px-0 ${PAGE_COUNT}`}>
          <span>Could not load the files sent from {app}.</span>
          <TryAgainButton className={BUTTON} onAgain={() => onRetrySent?.()} />
        </div>
      ) : files.length ? null : (
        <p className={`flex min-h-11 items-center px-2.5 py-1 phone:px-0 ${PAGE_COUNT}`}>
          {sentFiles === "loading" ? null : searching && total ? `No ${plural} match your search.` : nothing ?? `No ${plural} in this project yet.`}
        </p>
      )}
    </section>
  );
}

function openHref(app: "Survey" | "Plot", file: AppFile, projectId: string): string {
  const channel = webReleaseChannel();
  if (app === "Plot") return plotAppUrl(channel, file.sent ? { project: projectId } : { project: projectId, job: file.id });
  // Survey opens a project's drawing from ?project=&doc=, and one in no project from ?docId=.
  return `${surveyAppUrl(channel)}/?${new URLSearchParams(isLooseSurveyDocuments(projectId) ? { docId: file.id }
    : file.sent ? { project: projectId } : { project: projectId, doc: file.id })}`;
}

function AppFileRow({ app, file, project, selected, busy, importing, error, onImport, onExplain }: {
  app: "Survey" | "Plot";
  file: AppFile;
  project: ProjectEntry;
  selected: boolean;
  busy: boolean;
  importing: boolean;
  error: unknown;
  onImport?: (file: AppFile) => void;
  onExplain: (reason: string) => void;
}) {
  const transfer = file.sent ? file.id : file.transferId;
  const blocked = project.role === "viewer" ? VIEWER_CANNOT_IMPORT
    : app === "Plot" && !transfer && file.hasCloudFile === false ? PLOT_NOT_ONLINE : null;
  const href = blocked ? null : transfer ? importHref(project.id, { transfer })
    : app === "Plot" ? importHref(project.id, { plotJob: file.id }) : null;
  return (
    <li
      id={selected ? `project-doc-${file.id}` : undefined}
      aria-current={selected ? "true" : undefined}
      data-app-file={file.id}
      className={`home-file-row relative ${selected ? "bg-[var(--bg-elev-3)]" : ""}`}
    >
      <div className="flex min-h-11 min-w-0 items-center gap-3 pl-[46px] pr-2.5 @max-[480px]:flex-wrap @max-[480px]:pl-2.5 @max-[480px]:gap-y-1.5 @max-[480px]:py-2 phone:flex-wrap phone:pl-2.5 phone:gap-y-1.5 phone:py-2">
        <span aria-hidden="true" className="grid w-10 flex-none place-items-center text-[var(--ink-muted)]"><HomeIcon name={app === "Plot" ? "plotApp" : "surveyApp"} size={16} /></span>
        <span className="line-clamp-2 min-w-0 flex-1 text-[12px] leading-[16px] text-[var(--ink)] [overflow-wrap:anywhere] phone:text-[13px] phone:font-semibold" data-tip={file.name}>{file.name}</span>
        <span className="flex flex-none items-center gap-1.5 @max-[480px]:w-full @max-[480px]:pl-[52px] @max-[300px]:pl-0 phone:w-full phone:pl-[52px]">
          <a data-state-control="" className={BUTTON} href={openHref(app, file, project.id)} target="_blank" rel="noreferrer">Open in {app}</a>
          {href ? <Link data-state-control="" className={`${BUTTON} min-w-[76px]`} href={href}>Import</Link> : (
            <button
              type="button"
              className={`${BUTTON} min-w-[76px]`}
              disabled={busy && !blocked}
              aria-disabled={blocked ? true : undefined}
              aria-busy={importing || undefined}
              data-tip={blocked ?? undefined}
              onClick={() => (blocked ? onExplain(blocked) : onImport?.(file))}
            ><BusyLabel busy={importing} doing="Importing…">Import</BusyLabel></button>
          )}
        </span>
      </div>
      {error ? <p role="alert" className="px-2.5 pb-2 pl-[98px] text-[12px] leading-[1.4] text-[var(--danger-text)] phone:pl-[62px]">{failureWords("Could not import this Survey document", error)}</p> : null}
    </li>
  );
}
