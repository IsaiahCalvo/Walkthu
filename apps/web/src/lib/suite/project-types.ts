export type ProjectEntry = { id: string; name: string; role?: string };
export type ProjectAsset = { id: string; name: string; transferId?: string; hasCloudFile?: boolean };
export type ProjectList = {
  projects: ProjectEntry[];
  previousOffset: number | null;
  nextOffset: number | null;
  linkedProjectId?: string;
};
export type ProjectAssets = { project?: ProjectEntry; walks: ProjectAsset[]; documents: ProjectAsset[]; drawings: ProjectAsset[] };
