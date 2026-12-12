"use client";

import Link from "next/link";
import { webReleaseChannel } from "@/lib/release-channel";
import { plotAppUrl, surveyAppUrl } from "@/lib/suite-apps";
import { importHref } from "@/lib/suite/import-link";
import { LOCAL_PLOT_JOB } from "@/lib/suite/plot-job";
import { isLooseSurveyDocuments, type ProjectAsset, type ProjectAssets, type ProjectEntry } from "@/lib/suite/project-types";
import type { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { BUTTON, LABEL, LEDGER_HEAD, LEDGER_ROW, PAGE_COUNT, buttonClass, ledgerGridClass } from "./home-control-classes";
import { fmtSize, useEditedParts } from "./home-formatters";
import type { Walkthrough } from "./home-types";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { AssetTable, DetailPlaceholder, TABLE_ROW } from "./projects-panel-parts";

type Transfers = Awaited<ReturnType<typeof listSuiteTransfers>>["transfers"];

const ROW_BUTTON = buttonClass("ghost", "xs");

/** The picked project's tables: its Walkthru documents, Survey documents,
 * Plot drawings, and job packages ready to import. */
export function ProjectDetailBody({
  project,
  detail,
  failed,
  transfers,
  editableWalkIds,
  onRetry,
  selectedDocumentId = null,
  query,
  importing,
  onImportPdf,
  documentsById,
}: {
  /** Home's own list, for each Walkthru document's picture, date and size. */
  documentsById?: ReadonlyMap<string, Walkthrough>;
  selectedDocumentId?: string | null;
  project: ProjectEntry;
  detail: ProjectAssets | null;
  failed: boolean;
  transfers: Transfers;
  editableWalkIds: string[];
  onRetry: () => void;
  query: string;
  importing: boolean;
  onImportPdf?: (entry: ProjectAsset) => void;
}) {
  if (failed) {
    return (
      <div role="alert" className="flex items-center gap-3 py-2">
        <p className={PAGE_COUNT}>Could not load this project.</p>
        <button type="button" className={BUTTON} onClick={onRetry}>Try again</button>
      </div>
    );
  }
  if (!detail) return <DetailPlaceholder />;

  const matchingTransfer = (entry: ProjectAsset, app: "survey" | "plot") =>
    entry.transferId ?? transfers.find((transfer) =>
      transfer.sourceApp === app && transfer.metadata?.sourceId === entry.id)?.transferId;
  const search = query.trim().toLowerCase();
  const matches = ({ name }: ProjectAsset) => name.toLowerCase().includes(search);
  const available = transfers
    .filter(({ transferId }) =>
      !detail.documents.some((entry) => matchingTransfer(entry, "survey") === transferId) &&
      !detail.drawings.some((entry) => matchingTransfer(entry, "plot") === transferId))
    .map(({ transferId, title }) => ({ id: transferId, name: title || "Job package" }))
    .filter(matches);

  const loose = isLooseSurveyDocuments(project.id);
  return (
    <div className="flex flex-col gap-5">
      {!loose && <ProjectDocuments
        project={project}
        entries={detail.walks.filter(matches)}
        documentsById={documentsById}
        editableWalkIds={editableWalkIds}
        emptyText={search ? "No Walkthru documents match." : "No Walkthru documents yet."}
      />}
      <AssetTable title="Survey documents" entries={detail.documents.filter((entry) => entry.id === selectedDocumentId || matches(entry))}
        emptyText={search ? "No Survey documents match." : loose ? "No Survey documents outside a project." : undefined} selectedId={selectedDocumentId} render={(entry) => (
          <CrossAppRow entry={entry} app="Survey" project={project} transferId={matchingTransfer(entry, "survey")}
            importing={importing} onImportPdf={onImportPdf ? () => onImportPdf(entry) : undefined} />
        )} />
      {!loose && <AssetTable title="Plot drawings" entries={detail.drawings.filter(matches)}
        emptyText={search ? "No Plot drawings match." : undefined} render={(entry) => (
        <CrossAppRow entry={entry} app="Plot" project={project} transferId={matchingTransfer(entry, "plot")} />
      )} />}
      {available.length ? (
        <AssetTable
          title="Ready to import"
          entries={available}
          render={(entry) => (
            <div className={TABLE_ROW}>
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              <Link className={ROW_BUTTON} href={importHref(project.id, { transfer: entry.id })}>Import into Walkthru</Link>
            </div>
          )}
        />
      ) : null}
    </div>
  );
}

function CrossAppRow({ entry, app, project, transferId, importing, onImportPdf }: {
  entry: ProjectAsset;
  app: "Survey" | "Plot";
  project: ProjectEntry;
  transferId?: string;
  importing?: boolean;
  onImportPdf?: () => void;
}) {
  const channel = webReleaseChannel();
  // Survey opens a project's drawing from ?project=&doc=, and one in no project from ?docId=.
  const open = app === "Survey"
    ? `${surveyAppUrl(channel)}/?${new URLSearchParams(isLooseSurveyDocuments(project.id)
      ? { docId: entry.id } : { project: project.id, doc: entry.id })}`
    : plotAppUrl(channel, { project: project.id, job: entry.id });
  const transfer = entry.transferId ?? transferId;
  const canImport = project.role !== "viewer";
  const localPlot = app === "Plot" && !transfer && entry.hasCloudFile === false;
  const href = canImport && (transfer ? importHref(project.id, { transfer })
    : app === "Plot" && !localPlot ? importHref(project.id, { plotJob: entry.id }) : null);
  return (
    <div className={`${TABLE_ROW} flex-wrap`}>
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <p>{entry.name}</p>
        {localPlot && <p className={PAGE_COUNT}>{LOCAL_PLOT_JOB}</p>}
      </div>
      <a className={ROW_BUTTON} href={open}>Open in {app}</a>
      {href && <Link className={ROW_BUTTON} href={href}>Import into Walkthru</Link>}
      {!href && canImport && onImportPdf && (
        <button type="button" className={ROW_BUTTON} disabled={importing} onClick={onImportPdf}>Import PDF into Walkthru</button>
      )}
    </div>
  );
}

/**
 * The project's Walkthru documents in Home's own columns (KAL-907): picture,
 * File, Project, Last edited and Size, as Survey lists a project's files the
 * way it lists Documents.
 */
function ProjectDocuments({
  project,
  entries,
  documentsById,
  editableWalkIds,
  emptyText,
}: {
  project: ProjectEntry;
  entries: ProjectAsset[];
  documentsById?: ReadonlyMap<string, Walkthrough>;
  editableWalkIds: string[];
  emptyText: string;
}) {
  return (
    <section aria-label="Documents" className="min-w-0">
      <h3 className={`flex h-7 items-center gap-1.5 ${LABEL}`}>
        Documents
        <span className="font-normal tabular-nums">{entries.length}</span>
      </h3>
      {entries.length ? (
        <div className="home-ledger-scroll min-w-0">
          <div role="presentation" className={`${LEDGER_HEAD} ${ledgerGridClass(false)} max-sm:hidden`} data-testid="project-documents-head">
            <span />
            <span />
            <span className="px-[14px]" data-ledger-label="">File</span>
            <span className="home-col-project pr-3" data-ledger-label="">Project</span>
            <span className="home-col-edited" data-ledger-label="">Last edited</span>
            <span className="home-col-size" data-ledger-label="">Size</span>
            <span />
          </div>
          <ul>
            {entries.map((entry) => (
              <ProjectDocumentRow
                key={entry.id}
                project={project}
                entry={entry}
                doc={documentsById?.get(entry.id)}
                editable={editableWalkIds.includes(entry.id)}
              />
            ))}
          </ul>
        </div>
      ) : (
        <p className={`px-2.5 py-2 ${PAGE_COUNT}`}>{emptyText}</p>
      )}
    </section>
  );
}

function ProjectDocumentRow({
  project,
  entry,
  doc,
  editable,
}: {
  project: ProjectEntry;
  entry: ProjectAsset;
  doc?: Walkthrough;
  editable: boolean;
}) {
  const updatedAt = doc?.updated_at ?? entry.updated_at;
  const { time: editedTime, date: editedDate } = useEditedParts(updatedAt);
  const size = fmtSize(doc?.size_bytes ?? entry.size_bytes);
  return (
    <li>
      <Link
        className={`${LEDGER_ROW} ${ledgerGridClass(false)} cursor-pointer text-[var(--ink)]`}
        data-project-document={entry.id}
        aria-label={doc?.name ?? entry.name}
        href={editable
          ? `/walkthroughs/${entry.id}` : `/survey-projects/${project.id}/walks/${entry.id}`}
      >
        <span className="px-2 empty:px-0" />
        <span className="flex items-center justify-center">
          <WalkthroughThumbnail walkthroughId={entry.id} thumbnail={doc?.thumbnail ?? entry.thumbnail} variant="row" />
        </span>
        <span className="flex min-w-0 flex-col justify-center px-[14px] py-3">
          <span className="truncate text-[13px] font-semibold">{doc?.name ?? entry.name}</span>
          <span className="hidden truncate text-[12px] leading-[1.4] text-[var(--ink-muted)] max-sm:block">
            {[project.name, editedDate || null].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="home-col-project min-w-0 truncate py-3 pr-3 text-[12px] text-[var(--ink-muted)]">
          {project.name}
        </span>
        <span className="home-col-edited min-w-0 py-[10px] text-[11px] leading-[1.35] tabular-nums">
          <span className="block font-semibold">{updatedAt ? editedTime : "\u00a0"}</span>
          <span className="block text-[var(--ink-muted)]">{updatedAt ? editedDate : "\u00a0"}</span>
        </span>
        <span className="home-col-size min-w-0 py-3 text-[11px] tabular-nums">{size}</span>
        <span />
      </Link>
    </li>
  );
}
