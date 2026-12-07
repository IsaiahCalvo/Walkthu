"use client";

import Link from "next/link";
import { plotProjectUrl } from "@walkthrough/shared";
import type { ProjectAsset, ProjectAssets, ProjectEntry } from "@/lib/suite/project-types";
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
}: {
  selectedDocumentId?: string | null;
  project: ProjectEntry;
  detail: ProjectAssets | null;
  failed: boolean;
  transfers: Transfers;
  editableWalkIds: string[];
  onRetry: () => void;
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
  const available = transfers.filter(({ transferId }) =>
    !detail.documents.some((entry) => matchingTransfer(entry, "survey") === transferId) &&
    !detail.drawings.some((entry) => matchingTransfer(entry, "plot") === transferId));

  return (
    <div className="flex flex-col gap-5">
      <AssetTable title="Documents" entries={detail.walks} emptyText="No Walkthru documents yet." render={(entry) => (
        <Link
          className={`${TABLE_ROW} cursor-pointer`}
          href={editableWalkIds.includes(entry.id)
            ? `/walkthroughs/${entry.id}` : `/survey-projects/${project.id}/walks/${entry.id}`}
        >
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        </Link>
      )} />
      <AssetTable title="Survey documents" entries={detail.documents} selectedId={selectedDocumentId} render={(entry) => (
        <CrossAppRow entry={entry} app="Survey" project={project} transferId={matchingTransfer(entry, "survey")} />
      )} />
      <AssetTable title="Plot drawings" entries={detail.drawings} render={(entry) => (
        <CrossAppRow entry={entry} app="Plot" project={project} transferId={matchingTransfer(entry, "plot")} />
      )} />
      {available.length ? (
        <AssetTable
          title="Ready to import"
          entries={available.map(({ transferId, title }) => ({ id: transferId, name: title || "Job package" }))}
          render={(entry) => (
            <div className={TABLE_ROW}>
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              <Link className={ROW_BUTTON} href={importHref(project.id, entry.id)}>Import to Walkthru</Link>
            </div>
          )}
        />
      ) : null}
    </div>
  );
}

function importHref(project: string, transfer: string) {
  return `/import?${new URLSearchParams({ project, transfer })}`;
}

function CrossAppRow({ entry, app, project, transferId }: {
  entry: ProjectAsset;
  app: "Survey" | "Plot";
  project: ProjectEntry;
  transferId?: string;
}) {
  const open = app === "Survey"
    ? `https://survey.kalvoe.com/?${new URLSearchParams({ project: project.id, doc: entry.id })}`
    : `${plotProjectUrl(project.id)}&job=${encodeURIComponent(entry.id)}`;
  const transfer = entry.transferId ?? transferId;
  return (
    <div className={`${TABLE_ROW} flex-wrap`}>
      <span className="min-w-0 flex-1 truncate">{entry.name}</span>
      <a className={ROW_BUTTON} href={open}>Open in {app}</a>
      {project.role !== "viewer" && (transfer ? (
        <Link className={ROW_BUTTON} href={importHref(project.id, transfer)}>Import to Walkthru</Link>
      ) : (
        <span className={PAGE_COUNT}>Send from {app} to import</span>
      ))}
    </div>
  );
}
