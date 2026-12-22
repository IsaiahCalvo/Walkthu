export type ProjectEntry = {
  id: string;
  name: string;
  role?: string;
  /** This person made the project (projects.user_id): only they may delete
   * it. Absent when the server could not tell. */
  creator?: boolean;
};
/** Survey's own rules for a project's name (its projectNameRules.js). */
export const PROJECT_NAME_MAX = 255;
export const PROJECT_NAME_TAKEN = "A project with this name already exists. Please choose a different name.";

export type ProjectAsset = {
  id: string;
  name: string;
  transferId?: string;
  hasCloudFile?: boolean;
  /** A Walkthru or Survey document's owner, when this person may read it. */
  ownerId?: string;
};
export type ProjectList = {
  projects: ProjectEntry[];
  previousOffset: number | null;
  nextOffset: number | null;
  linkedProjectId?: string;
  /** With ?survey=1 on the first page: your own Survey documents in no project. */
  looseSurveyCount?: number;
};
/**
 * Home's Projects list starts with "Survey documents": your own Survey
 * documents that sit in no project, which Survey lists on its Documents page.
 * Not a real project, so its id is not a UUID and never reaches a project call.
 */
export const LOOSE_SURVEY_DOCUMENTS: ProjectEntry = { id: "survey-documents", name: "Survey documents", role: "loose" };
export const isLooseSurveyDocuments = (projectId: string | null | undefined) => projectId === LOOSE_SURVEY_DOCUMENTS.id;

export type ProjectAssets = { project?: ProjectEntry; walks: ProjectAsset[]; documents: ProjectAsset[]; drawings: ProjectAsset[] };

/** A project of yours in Survey's Archive (deleted from Home or Survey). */
export type ArchivedProject = {
  id: string;
  name: string;
  archivedAt: string | null;
  /** When Survey's sweep deletes it forever. */
  expiresAt: string | null;
  /** The Survey documents that went to Archive with it. */
  documentCount: number;
};
