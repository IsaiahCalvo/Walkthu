// Walkthru's types for Survey's teamCsv.js (copied byte for byte; see README.md).
export type InviteCsvRow = { email: string; role: "Viewer" | "Editor" };
export declare const INVITE_CSV_EXAMPLE: string;
export declare const INVITE_NOTE_MAX: number;
export declare function parseInviteCsv(text: string, options?: { fallbackRole?: string }): { rows: InviteCsvRow[]; problems: string[] };
export declare function csvRoleSummary(rows: readonly InviteCsvRow[]): string;
export declare function teamCsv(rows: readonly { name: string; email: string; role: string; status: string; access: string; added: string }[]): string;
export declare function teamCsvFileName(projectName: string, now?: Date): string;
