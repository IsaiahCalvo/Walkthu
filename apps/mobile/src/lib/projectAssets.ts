import type { ReleaseChannel } from "@walkthrough/shared";

/** One thing listed in a project: a Walkthru document, a Survey document or a Plot drawing. */
export type ProjectAssetRow = { id: string; name: string };

export type ProjectAssetLists = {
  walks: ProjectAssetRow[];
  surveyDocuments: ProjectAssetRow[];
  plotDrawings: ProjectAssetRow[];
};

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Rows with a real id; a blank name reads "Untitled", as on the web. */
export function assetRows(rows: unknown, idKey = "id"): ProjectAssetRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const record = row as Record<string, unknown>;
    const id = record[idKey] ?? record.id;
    if (typeof id !== "string" || !UUID.test(id)) return [];
    const name = record.name ?? record.title;
    return [{ id, name: typeof name === "string" && name.trim() ? name : "Untitled" }];
  });
}

/**
 * The Survey documents and Plot drawings from Survey's
 * `suite_list_project_assets` answer (the same call Walkthru web and Plot use).
 */
export function otherAppAssets(data: unknown): Pick<ProjectAssetLists, "surveyDocuments" | "plotDrawings"> {
  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  return {
    surveyDocuments: assetRows(record.documents, "document_id"),
    plotDrawings: assetRows(record.plot_jobs, "job_id"),
  };
}

const SURVEY_ORIGINS: Record<ReleaseChannel, string> = {
  stable: "https://survey.kalvoe.com",
  nightly: "https://survey-nightly.kalvoe.com",
};

/** Survey opens the project's drawing from ?project=&doc= once signed in. */
export function surveyDocumentUrl(channel: ReleaseChannel, projectId: string, documentId: string): string {
  const url = new URL("/", SURVEY_ORIGINS[channel] ?? SURVEY_ORIGINS.stable);
  url.searchParams.set("project", projectId);
  url.searchParams.set("doc", documentId);
  return url.href;
}

/** A Survey document outside any project opens from ?docId= (Survey's share-link path). */
export function surveyLibraryDocumentUrl(channel: ReleaseChannel, documentId: string): string {
  const url = new URL("/", SURVEY_ORIGINS[channel] ?? SURVEY_ORIGINS.stable);
  url.searchParams.set("docId", documentId);
  return url.href;
}

/**
 * The Projects list's first row: your own Survey documents that sit in no
 * project, which Survey lists on its Documents page. Not a real project, so
 * its id is not a UUID and never reaches a project call.
 */
export const LOOSE_SURVEY_DOCUMENTS = { id: "survey-documents-not-in-a-project", name: "Survey documents" } as const;

export function isLooseSurveyDocuments(projectId: string | null | undefined): boolean {
  return projectId === LOOSE_SURVEY_DOCUMENTS.id;
}

/** Plot remembers its Nightly setting on the device, so set it both ways (as the web). */
export function plotDrawingUrl(channel: ReleaseChannel, projectId: string, jobId: string): string {
  const url = new URL("https://plot.kalvoe.com/");
  url.searchParams.set("nightly", channel === "nightly" ? "1" : "0");
  url.searchParams.set("project", projectId);
  url.searchParams.set("job", jobId);
  return url.href;
}

export function assetCount(lists: ProjectAssetLists): number {
  return lists.walks.length + lists.surveyDocuments.length + lists.plotDrawings.length;
}

/** Each list keeps only the rows whose name holds the search words. */
export function filterAssets(lists: ProjectAssetLists, query: string): ProjectAssetLists {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return lists;
  const keep = (rows: ProjectAssetRow[]) =>
    rows.filter(({ name }) => words.every((word) => name.toLowerCase().includes(word)));
  return { walks: keep(lists.walks), surveyDocuments: keep(lists.surveyDocuments), plotDrawings: keep(lists.plotDrawings) };
}
