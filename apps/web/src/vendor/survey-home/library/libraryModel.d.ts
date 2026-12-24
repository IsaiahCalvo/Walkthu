// Walkthru's types for Survey's library/libraryModel.js (copied byte for byte; see README.md).
export type LibraryKind = "category" | "categoryType";
export type LibraryScope = "mine" | "company";
export type LibraryEntry = {
  id: string; kind: LibraryKind; parentId: string | null; name: string; scope: LibraryScope;
  companyId: string | null; createdBy: string | null; createdAt: string | null; updatedAt: string | null; removedAt: string | null;
};
export type LibraryCompany = { id: string; role: string } | null;
export const LIBRARY_KIND: { readonly CATEGORY: "category"; readonly CATEGORY_TYPE: "categoryType" };
export const LIBRARY_SCOPE: { readonly MINE: "mine"; readonly COMPANY: "company" };
export const LIBRARY_WORDS: Readonly<Record<string, string>>;
export function normalizeEntryName(name: unknown): string;
export function manageRefusal(entry: LibraryEntry, who: { userId: string | null; company: LibraryCompany }): string;
export function libraryOutline(entries: readonly LibraryEntry[], library: { scope: LibraryScope; companyId?: string | null; userId?: string | null }): (LibraryEntry & { types: LibraryEntry[] })[];
