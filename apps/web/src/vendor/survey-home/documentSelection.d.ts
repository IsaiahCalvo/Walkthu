// Walkthru's types for Survey's documentSelection.js (copied byte for byte; see README.md).
export type SelectionMode = "single" | "toggle" | "range";

export declare function selectionModeFromEvent(
  event: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean } | null | undefined,
): SelectionMode;
export declare function nextDocumentSelection(input: {
  order: readonly string[];
  selected: ReadonlySet<string>;
  anchor: string | null;
  id: string;
  mode: SelectionMode;
}): { selected: Set<string>; anchor: string | null };
export declare function pruneSelection(selected: ReadonlySet<string>, visibleIds: readonly string[]): ReadonlySet<string>;
export declare function selectAllCheckState(selectedCount: number, total: number): "true" | "mixed" | "false";
