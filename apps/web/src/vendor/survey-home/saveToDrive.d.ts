// Walkthru's types for Survey's saveToDrive.js (copied byte for byte; see README.md).
export type SavePlace<Id = unknown> = { title: string; id: Id; save: boolean; search?: boolean; source?: string };
export type SaveSource<Id = unknown> = { id: string; label: string; place?: SavePlace<Id>; link?: boolean; hidden?: () => boolean };
export type SaveProblem = Error & { kind?: "connect" | "taken" | "gone"; replace?: boolean };
export type SaveToDriveOptions<Id = unknown, Made = unknown> = {
  drive: string;
  company: string;
  types: readonly { id: string; label: string; name: string; ending: string }[];
  start: SavePlace<Id>[];
  keep?: string;
  sources?: SaveSource<Id>[];
  browse?: (place: SavePlace<Id>, ask: { search: string }) => Promise<SavePlace<Id>[]>;
  openLink?: (url: string) => Promise<SavePlace<Id>>;
  choices?: { label: string; words: () => string; mount: (host: HTMLElement) => void | (() => void); fixed?: (type: string) => boolean };
  onType?: (type: string) => void;
  connected: () => Promise<boolean>;
  connect: (ask: { signal: AbortSignal }) => Promise<boolean | void>;
  connectHelp?: (host: HTMLElement) => void | (() => void);
  make: (type: string, ask: { signal: AbortSignal; say: (words: string) => void }) => Promise<Made | null>;
  save: (file: Made, to: {
    name: string; place: SavePlace<Id>; taken: "ask" | "replace" | "copy"; signal: AbortSignal; say: (words: string) => void;
  }) => Promise<{ name: string; url?: string | null }>;
  saved: (saved: { name: string; url: string | null; place: string }) => void;
  close: () => void;
  words: (error: unknown, fallback: string) => string;
  stops?: boolean;
  onBusy?: (busy: boolean) => void;
  classes: { button: string; primary: string; field: string };
  error?: string;
  storage?: Storage;
};
export declare function driveFileName(typed: string, ending?: string): string | null;
export declare function keptPlace<Id = unknown>(storage: Pick<Storage, "getItem"> | null, key: string): SavePlace<Id>[] | null;
export declare function mountSaveToDrive<Id = unknown, Made = unknown>(
  hosts: { body: HTMLElement; foot: HTMLElement },
  options: SaveToDriveOptions<Id, Made>,
): { changed(): void; connected(): void; destroy(): void };
