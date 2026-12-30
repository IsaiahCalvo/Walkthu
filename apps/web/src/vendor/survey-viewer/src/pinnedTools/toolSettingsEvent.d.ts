export const OPEN_TOOL_SETTINGS_EVENT: string;
export function askForToolSettings(tool: string, options?: { keyboard?: boolean }): void;
export function showToolSettingsRow(row: Element | null, options?: { wash?: string; keyboard?: boolean }): void;
