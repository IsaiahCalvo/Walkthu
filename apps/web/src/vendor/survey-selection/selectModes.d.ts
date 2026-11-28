export type SelectMode = "rectangle" | "lasso" | "text";
export const SELECT_MODE_OPTIONS: readonly {mode: SelectMode; label: string; hint: string}[];
export const SELECT_MODE_STORAGE_KEY: string;
export function getSelectModeIconName(mode: SelectMode): string;
export function loadSelectMode(storage?: Storage): SelectMode;
export function saveSelectMode(mode: SelectMode, storage?: Storage): void;
