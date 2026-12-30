export type ProjectEntry = {
  id: string;
  name: string;
  role?: string;
  /** This person made the project (projects.user_id): only they may delete
   * it. Absent when the server could not tell. */
  creator?: boolean;
  /** What Project settings holds. */
  description?: string;
  coverPath?: string;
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
  /** Of a teammate's walk in the project, which Home's own list doesn't hold:
   * its owner's name (also after they left), its last edit and first page. */
  ownerName?: string;
  updatedAt?: string;
  preview?: { format: string; signedUrl: string; originalFilename: null; width: number | null; height: number | null; rotation?: 90 | 180 | 270 };
};
export type ProjectList = {
  projects: ProjectEntry[];
  previousOffset: number | null;
  nextOffset: number | null;
  linkedProjectId?: string;
  /** The walk's project, when it is in this person's own Archive. */
  archivedProject?: { id: string; name: string };
  /** With ?survey=1 on the first page: your own Survey documents in no project. */
  looseSurveyCount?: number;
};
/**
 * Home's Projects list starts with "No project": your own Survey documents
 * that sit in no project, which Survey lists on its Documents page.
 * Not a real project, so its id is not a UUID and never reaches a project call.
 */
export const LOOSE_SURVEY_DOCUMENTS: ProjectEntry = { id: "survey-documents", name: "No project", role: "loose" };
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
