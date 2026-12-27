export type FileDropTarget = {
  key: string;
  kind: string;
  el?: Element | null;
  projectId?: string | null;
  projectName?: string | null;
};
export function isFileDrag(dataTransfer: DataTransfer | null | undefined): boolean;
export function resolveProjectDropTarget<P extends { id: string; name: string }>(from: {
  rowProjectId?: string | null;
  openProject?: P | null;
  projects?: readonly P[];
  canAdd?: (project: P) => boolean;
}): FileDropTarget | null;
export function installStrayFileDropGuard(target?: Window | null): () => void;
