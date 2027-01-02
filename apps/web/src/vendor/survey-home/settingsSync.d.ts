// Walkthru's types for Survey's settingsSync.js (copied byte for byte; see README.md).
export type SaveBackChoice = "off" | "1" | "5" | "15" | "30" | "60";
export declare const SAVE_BACK_CHOICES: ReadonlyArray<Readonly<{ value: SaveBackChoice; label: string }>>;
export declare function saveBackChoice(link: { off?: boolean | null; minutes?: number | null }): SaveBackChoice;
export declare function saveBackPatch(choice: SaveBackChoice): { syncOff: boolean; syncMinutes?: number };
export declare function saveBackLine(
  link: { place: string; off: boolean; error?: string | null; savedAt?: string | null },
  ago: (at: string) => string,
): string;
export declare function syncWords(now: { online: boolean; waiting: number; sending?: boolean; thing?: string }): {
  state: "ok" | "offline" | "waiting" | "saving";
  label: string;
  detail: string;
  canSend: boolean;
};
export declare const KEPT_HERE: Readonly<Record<"title" | "hint" | "waiting", string>>;
export declare const SAVE_BACK: Readonly<Record<"title" | "hint" | "failed" | "notSaved", string>>;
