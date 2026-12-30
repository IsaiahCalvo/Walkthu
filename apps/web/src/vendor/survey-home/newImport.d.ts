// Walkthru's types for Survey's newImport.js (copied byte for byte; see README.md).
export type QuickPaperId = "blank" | "notebook" | "grid" | "dots";
export type NewPaper = { sizeId: string; orientation: "portrait" | "landscape" };
export type OtherAppWork = Readonly<Record<string, boolean>>;
export type KnownWork = { apps: OtherAppWork; at: number };
type Box = { width: number; height: number };
type Store = Pick<Storage, "getItem" | "setItem"> | null;
export declare const QUICK_PAPERS: readonly { readonly id: QuickPaperId; readonly label: string; readonly name: string; readonly paper: QuickPaperId; readonly pages: number }[];
export declare const SHEET_ROOM: number;
export declare function sheetSize(box: Box, room?: number): Box;
export declare function sheetPaths(id: string, size: Box): Partial<Record<"rule" | "margin" | "dot", string>>;
export declare function lastPaper(storage: Store, sizeIds: readonly string[], fallbackSize: string): NewPaper;
export declare function keepPaper(storage: Store, paper: NewPaper): void;
export declare function driveWord(state: { signedIn: boolean; connected: boolean | null }): "Sign in" | "Connect" | null;
export declare function knownWork(storage: Store, userId: string | null | undefined): KnownWork | null;
export declare function keepWork(storage: Store, userId: string | null | undefined, apps: OtherAppWork, now?: number): KnownWork;
export declare function workIsStale(known: KnownWork | null, names: readonly string[], now?: number): boolean;
