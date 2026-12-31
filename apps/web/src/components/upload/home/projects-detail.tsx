"use client";

import { useState } from "react";
import { isLooseSurveyDocuments, type ProjectAsset, type ProjectAssets, type ProjectEntry } from "@/lib/suite/project-types";
import type { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { matchesSearch } from "@/lib/search-match";
import { BUTTON, PAGE_COUNT } from "./home-control-classes";
import { useHomeToast } from "./home-toast";
import type { Walkthrough } from "./home-types";
import { ProjectAppFiles, type AppFile } from "./project-app-files";
import { ProjectFiles, type PhoneSelectSlots } from "./project-files";
import type { ProjectView } from "./project-view-switch";
import { DetailPlaceholder } from "./projects-panel-parts";
import { TryAgainButton } from "@/components/try-again-button";

type Transfers = Awaited<ReturnType<typeof listSuiteTransfers>>["transfers"];

/** The picked project's Files tab: its Walkthru documents first, then a
 * section for each other app, Survey documents and Plot drawings. A job
 * package sent here waits in the section of the app it came from. */
export function ProjectDetailBody({
  project,
  detail,
  failed,
  transfers,
  sentFiles = "ready",
  onRetrySent,
  editableWalkIds,
  onRetry,
  selectedDocumentId = null,
  query,
  onClearQuery,
  onImportPdf,
  onNew,
  uploading = false,
  view = "list",
  documentsById,
  userId = null,
  onChanged,
  phoneSelect = null,
}: {
  phoneSelect?: PhoneSelectSlots | null;
  userId?: string | null;
  /** The server changed (a document moved, left or went to Archive). */
  onChanged?: () => void;
  /** Home's own list, for each Walkthru document's picture, date and size. */
  documentsById?: ReadonlyMap<string, Walkthrough>;
  selectedDocumentId?: string | null;
  project: ProjectEntry;
  detail: ProjectAssets | null;
  /** Why it did not load, in words. */
  failed: string | null;
  transfers: Transfers;
  /** How the read of the files sent here from the other apps went. */
  sentFiles?: "loading" | "failed" | "ready";
  onRetrySent?: () => void;
  editableWalkIds: string[];
  onRetry: () => void;
  query: string;
  onClearQuery?: () => void;
  /** Brings a Survey document's PDF in; it throws when it can't. */
  onImportPdf?: (entry: ProjectAsset) => Promise<void>;
  /** New / Import, for an empty project. None for a viewer. */
  onNew?: () => void;
  uploading?: boolean;
  view?: ProjectView;
}) {
  const toast = useHomeToast();
  const [importing, setImporting] = useState<string | null>(null);
  const [importError, setImportError] = useState<{ id: string; error: unknown } | null>(null);
  if (failed) {
    return (
      <div role="alert" className="grid justify-items-start gap-2 py-2">
        <p className={PAGE_COUNT}>{failed}</p>
        <TryAgainButton className={BUTTON} onAgain={onRetry} />
      </div>
    );
  }
  if (!detail) return <DetailPlaceholder />;

  const search = query.trim().toLowerCase();
  const matches = ({ name }: ProjectAsset) => matchesSearch(name, search);
  /** One app's files, each with the package sent for it, then the packages
   * sent for nothing on the list. */
  const appFiles = (entries: readonly ProjectAsset[], app: "survey" | "plot"): AppFile[] => {
    const sent = transfers.filter(({ sourceApp }) => sourceApp === app);
    const rows = entries.map((entry) => ({
      ...entry,
      transferId: entry.transferId ?? sent.find(({ metadata }) => metadata?.sourceId === entry.id)?.transferId,
    }));
    const listed = new Set(rows.flatMap(({ transferId }) => transferId ?? []));
    return [
      ...rows,
      ...sent.filter(({ transferId }) => !listed.has(transferId))
        .map(({ transferId, title }) => ({ id: transferId, name: title || "Job file", sent: true })),
    ];
  };
  const survey = appFiles(detail.documents, "survey");
  const plot = appFiles(detail.drawings, "plot");
  const loose = isLooseSurveyDocuments(project.id);
  const bring = async (file: AppFile) => {
    if (importing || !onImportPdf) return;
    setImporting(file.id);
    setImportError(null);
    try {
      await onImportPdf(file);
    } catch (error) {
      setImportError({ id: file.id, error });
    } finally {
      setImporting(null);
    }
  };
  const shared = {
    project, searching: Boolean(search), importing, importError, sentFiles, onRetrySent,
    onExplain: (reason: string) => toast.show({ text: reason }),
  };
  return (
    <div className="flex flex-1 flex-col gap-4">
      {loose ? null : (
        <ProjectFiles
          project={project}
          entries={detail.walks.filter(matches)}
          documentsById={documentsById}
          editableWalkIds={editableWalkIds}
          search={query.trim() && detail.walks.length ? { query, onClear: onClearQuery } : null}
          onNew={onNew}
          uploading={uploading}
          view={view}
          userId={userId}
          onChanged={onChanged}
          phoneSelect={phoneSelect}
        />
      )}
      <ProjectAppFiles
        {...shared}
        app="Survey"
        title="Survey documents"
        files={survey.filter((file) => file.id === selectedDocumentId || matches(file))}
        total={survey.length}
        selectedId={selectedDocumentId}
        onImport={onImportPdf ? (file) => void bring(file) : undefined}
        nothing={loose ? "No Survey documents outside a project." : undefined}
      />
      {loose ? null : (
        <ProjectAppFiles {...shared} app="Plot" title="Plot drawings" files={plot.filter(matches)} total={plot.length} />
      )}
    </div>
  );
}
