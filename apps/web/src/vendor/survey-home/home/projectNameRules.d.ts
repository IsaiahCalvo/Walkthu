// Walkthru's types for Survey's home/projectNameRules.js (copied byte for byte; see README.md).
export const PROJECT_NAME_MAX: number;
export const PROJECT_NAME_TAKEN: string;
export function cleanProjectName(value: unknown): string;
export function projectNameKey(value: unknown): string;
export function projectNameProblem(value: unknown): string;
export function freeCopyName(base: string, takenNames?: readonly string[]): string;
