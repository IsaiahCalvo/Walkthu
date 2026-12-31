// Walkthru's types for Survey's driveSource.js (copied byte for byte; see README.md).
import type { FileSource } from "./fileBrowser.js";
export type DrivePick = { provider: "msgraph" | "google"; driveId: string; itemId: string; name: string; size?: number };
export declare function driveSource(
  call: (action: string, body: Record<string, unknown>) => Promise<unknown>,
  options?: { macros?: boolean; google?: boolean; googleNote?: string; browseGoogle?: { label: string; run: () => unknown } | null },
): FileSource<DrivePick>;
