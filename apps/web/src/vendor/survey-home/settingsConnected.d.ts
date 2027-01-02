// Walkthru's types for Survey's settingsConnected.js (copied byte for byte; see README.md).
type KeptDrive = { connected?: boolean; email?: string | null };
export type DriveRow = {
  key: "onedrive" | "google-drive";
  service: "microsoft" | "google";
  provider: "msgraph" | "google";
  icon: "oneDrive" | "googleDrive";
  name: string;
  state: "checking" | "unknown" | "on" | "reconnect" | "none";
  line: string;
  action: "connect" | "disconnect" | "reconnect" | "retry" | null;
  on: boolean;
  kept: boolean;
  bad: boolean;
};
export declare function driveRows(now: {
  drives?: { checking?: boolean; failed?: boolean; microsoft?: KeptDrive; google?: KeptDrive };
  /** This browser's own Microsoft sign-in. Walkthru has none. */
  ms?: { linked?: boolean; ranOut?: boolean; unknown?: boolean; checking?: boolean; email?: string };
}): DriveRow[];
export declare function disconnectWords(row: { name: string }): { title: string; message: string; confirmLabel: string };
