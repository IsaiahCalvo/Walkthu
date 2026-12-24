// Walkthru's types for Survey's projectAccess/projectAccess.js (copied byte for byte; see README.md).
export type ProjectSettingsRow = {
  id: string; name: string; description: string | null; cover_path: string | null;
  company_access: string | null; organization_id: string | null; user_id: string | null;
};
export type AccessKind = "private" | "company";
export type AccessRole = "viewer" | "editor";
export type SettingsDraft = { name: string; description: string; access: AccessKind; role: AccessRole; coverFile: File | null; removeCover: boolean };
export function coverPath(projectId: string, previousPath: string | null | undefined, mime: string): string | null;
export const ACCESS_PRIVATE: "private";
export const ACCESS_COMPANY: "company";
export const COMPANY_ROLES: readonly { value: AccessRole; label: string }[];
export function accessOf(project: Pick<ProjectSettingsRow, "company_access"> | null): { kind: AccessKind; role: AccessRole };
export function settingsChanges(project: ProjectSettingsRow, draft: SettingsDraft): {
  name?: string; description?: string; access?: AccessRole | null; coverFile?: File; removeCover?: true;
};
export const NAME_MAX: number;
export const DESCRIPTION_MAX: number;
export function settingsProblem(draft: SettingsDraft): string | null;
export const ROLE_GUIDE: readonly { can: string; owner: boolean; editor: boolean; viewer: boolean }[];
export function accessSummary(project: ProjectSettingsRow | null, companyName?: string | null): string;
