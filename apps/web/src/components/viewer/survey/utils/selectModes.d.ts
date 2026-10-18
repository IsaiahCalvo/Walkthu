export type SelectMode = "rectangle" | "lasso" | "text";
export const SELECT_MODE_OPTIONS: readonly { tool: "select" | "text-select"; mode: SelectMode; label: string; hint: string }[];
export const SELECT_MODE_SHORT_LABELS: Record<SelectMode, string>;
export function loadSelectMode(storage?: Pick<Storage,"getItem">): SelectMode;
export function saveSelectMode(mode: SelectMode, storage?: Pick<Storage,"setItem">): void;
export function isSelectFamilyTool(tool: string): boolean;
export function getSelectModeIconName(mode?: SelectMode): string;
export function getSelectFamilyTransition(mode?: SelectMode): {activeTool:"select"|"text-select";selectionMode:SelectMode};
export function getToolSwitchSelectionClearReason(previous:string,next:string,options?:unknown): string|null;
