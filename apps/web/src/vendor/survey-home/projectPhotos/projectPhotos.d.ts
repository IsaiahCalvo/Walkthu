// Walkthru's types for Survey's projectPhotos/projectPhotos.js (copied byte for byte; see README.md).
export type ProjectPhoto = {
  id: string; project_id: string; path: string; marked_path?: string | null; uploaded_by: string | null; created_at: string;
  width?: number | null; height?: number | null; bytes?: number | null; caption?: string | null;
};
export type PhotoGrouping = "day" | "week" | "month";
export type PhotoFilter = { mine: boolean; linked: boolean; unlinked: boolean; uploaders: string[]; within: string; from: string; to: string };
export const PROJECT_PHOTOS_BUCKET: string;
export const PHOTO_MAX_BYTES: number;
export function photoMimeAllowed(mime: string): boolean;
export function photoPath(projectId: string, photoId: string, mime: string): string | null;
export function shownPath(photo: { path?: string | null; marked_path?: string | null } | null | undefined): string | null;
export const GROUPINGS: readonly { key: PhotoGrouping; label: string }[];
export function groupPhotos(photos: readonly ProjectPhoto[], grouping?: PhotoGrouping, now?: Date): { key: string; label: string; photos: ProjectPhoto[] }[];
export const WITHIN_OPTIONS: readonly { key: string; label: string }[];
export const EMPTY_FILTER: Readonly<PhotoFilter>;
export function filterIsEmpty(filter: PhotoFilter | null | undefined): boolean;
export function filterPhotos(photos: readonly ProjectPhoto[], filter: PhotoFilter, options?: { userId?: string | null; linkCounts?: ReadonlyMap<string, number>; now?: Date }): ProjectPhoto[];
export function uploadedOn(createdAt: string): string;
export function photoFileName(projectName: string, photo: ProjectPhoto, index?: number): string;
