// Walkthru's types for Survey's fileBrowser.js (copied byte for byte; see README.md).
import type { KeptLists } from "./keptLists.js";
export type FileStep = { id?: string; drive?: string; name?: string; folder?: string; site?: string };
export type FileRow<File = unknown> = {
  id: string; name: string; kind: string; where?: string; at?: string; size?: number; step?: FileStep; open?: File;
};
export type FileList<File = unknown> = { rows: FileRow<File>[]; more?: boolean };
type Ask = { signal: AbortSignal; say: (words: string) => void };
export type FilePlace = {
  id: string; name: string; icon: string; drive: string; empty?: string; note?: string;
  more?: { label: string; run: (ask: Ask) => unknown };
};
export type FileSource<File = unknown> = {
  places: FilePlace[];
  load(step: FileStep): Promise<FileList<File>>;
  search(text: string, drive: string): Promise<FileList<File>>;
  link?(url: string): Promise<FileRow<File>>;
};
/** `connect`: no sign-in, or it has ended. `none`: this account has nothing of the kind. */
export type FileProblem = Error & { kind?: "connect" | "none"; only?: boolean; again?: boolean };
export type FileBrowserOptions<File = unknown> = FileSource<File> & {
  start?: string;
  kept: KeptLists;
  /** False keeps the window. */
  open: (file: File, ask: Ask) => Promise<unknown>;
  connect: (drive: string, ask: { signal: AbortSignal }) => Promise<boolean | void>;
  connectHelp?: (host: HTMLElement, drive: string) => void | (() => void);
  drives: Record<string, { company: string; name: string; hint?: string }>;
  kinds: string;
  kindWords: Record<string, string>;
  icons: Record<string, string>;
  note?: string;
  words: (error: unknown, fallback: string) => string;
  close: () => void;
  onBusy?: (busy: boolean) => void;
  classes: { button: string; primary: string; field: string };
  error?: string;
};
export declare function isLink(text: string): boolean;
export declare function shortDate(value: string | null | undefined, now?: Date): string;
export declare function shortSize(bytes: number | null | undefined): string;
export declare function mountFileBrowser<File = unknown>(
  hosts: { body: HTMLElement; foot: HTMLElement },
  options: FileBrowserOptions<File>,
): { connected(drive?: string): void; back(): boolean; destroy(): void };
export declare function warmPlace<File = unknown>(source: Pick<FileSource<File>, "places" | "load"> & { kept: KeptLists }, id: string): Promise<void>;
