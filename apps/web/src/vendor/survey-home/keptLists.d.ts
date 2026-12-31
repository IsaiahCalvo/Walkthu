// Walkthru's types for Survey's keptLists.js (copied byte for byte; see README.md).
export type KeptList<Row> = { rows: Row[]; at: number; more?: boolean; way?: string };
export type KeptLists = {
  get<Row = unknown>(key: string): KeptList<Row> | null;
  put(key: string, value: { rows: readonly unknown[]; more?: boolean; way?: string }): void;
  all<Row = unknown>(prefix?: string): KeptList<Row>[];
  end(): void;
  drop(prefix?: string): void;
};
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export declare function keptLists(storage: Store | null | undefined, owner: string, now?: () => number): KeptLists;
export declare function clearKeptLists(storage: Pick<Storage, "length" | "key" | "removeItem">, options?: { except?: string | null }): void;
