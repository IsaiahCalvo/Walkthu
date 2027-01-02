// Walkthru's types for Survey's settingsSearch.js (copied byte for byte; see README.md).
import type { SettingsEntry } from "./settingsSections";
export declare function plain(text: unknown): string;
export declare function slips(a: string, b: string, most: number): number;
export declare function searchSettings(text: string, entries: readonly SettingsEntry[]): { results: SettingsEntry[]; elsewhere: SettingsEntry[]; typos: boolean };
export declare function nearSettings(text: string, entries: readonly SettingsEntry[]): SettingsEntry[];
export declare function markMatches(label: string, text: string): Array<[string, boolean]>;
