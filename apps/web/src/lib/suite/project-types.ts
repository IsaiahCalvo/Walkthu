export type ProjectEntry = { id: string; name: string; role?: string };
export type ProjectAsset = {
  id: string;
  name: string;
  transferId?: string;
  hasCloudFile?: boolean;
  /** Walkthru documents: Last edited, Size and the plan picture. */
  updated_at?: string;
  size_bytes?: number | null;
  thumbnail?: {
    format: string;
    signedUrl: string | null;
    originalFilename: string | null;
    width: number | null;
    height: number | null;
    rotation?: 90 | 180 | 270;
  };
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
