// Walkthru's types for Survey's searchMatchOptions.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type SearchMatchOptions = { matchCase?: boolean; wholeWord?: boolean };
export function searchMatchStarts(text: string, query: string, options?: SearchMatchOptions): number[];
export function searchMatchLength(query: string, options?: Pick<SearchMatchOptions, "matchCase">): number;
