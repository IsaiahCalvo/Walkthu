"use client";

import Link from "next/link";
import { webReleaseChannel } from "@/lib/release-channel";
import { plotAppUrl, surveyAppUrl } from "@/lib/suite-apps";
import { importHref } from "@/lib/suite/import-link";
import { LOCAL_PLOT_JOB } from "@/lib/suite/plot-job";
import { isLooseSurveyDocuments, type ProjectAsset, type ProjectAssets, type ProjectEntry } from "@/lib/suite/project-types";
import type { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { BUTTON, PAGE_COUNT, buttonClass } from "./home-control-classes";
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
}: {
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
      {!loose && <AssetTable title="Documents" entries={detail.walks.filter(matches)}
        emptyText={search ? "No Walkthru documents match." : "No Walkthru documents yet."} render={(entry) => (
        <Link
          className={`${TABLE_ROW} cursor-pointer`}
          href={editableWalkIds.includes(entry.id)
            ? `/walkthroughs/${entry.id}` : `/survey-projects/${project.id}/walks/${entry.id}`}
        >
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        </Link>
      )} />}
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
