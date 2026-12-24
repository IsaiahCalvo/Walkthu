// Walkthru's types for Survey's library/libraryStore.js (copied byte for byte; see README.md).
import type { LibraryCompany, LibraryEntry, LibraryKind, LibraryScope } from "./libraryModel.js";
export type LibraryState = {
  entries: LibraryEntry[]; outbox: unknown[]; company: LibraryCompany; serverRows: unknown[];
  status: "idle" | "syncing" | "offline" | "not-on-server"; error: string;
};
export type LibraryChange = { ok: boolean; reason?: string };
export type LibraryStore = {
  getState(): LibraryState;
  subscribe(listener: (state: LibraryState) => void): () => void;
  ready(): Promise<LibraryState>;
  refresh(): Promise<LibraryState>;
  add(entry: { kind?: LibraryKind; name: string; parentId?: string | null; scope?: LibraryScope }): LibraryChange;
  rename(id: string, name: string): LibraryChange;
  remove(id: string): LibraryChange;
};
export function libraryStatusLine(state: LibraryState): string;
export function libraryStoreFor(options: { client: unknown; userId: string; loadCompany?: () => Promise<unknown> }): LibraryStore | null;
