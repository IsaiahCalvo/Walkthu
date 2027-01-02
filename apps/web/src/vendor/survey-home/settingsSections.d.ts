// Walkthru's types for Survey's settingsSections.js (copied byte for byte; see README.md).
export type SettingsSectionId =
  | "account" | "security" | "notifications" | "plan" | "general" | "annotations"
  | "media" | "connected-services" | "sync" | "company" | "privacy" | "help";
export type SettingsSectionIcon =
  | "account" | "shieldCheck" | "bell" | "creditCard" | "settings" | "annotations"
  | "camera" | "plug" | "sync" | "company" | "lock" | "help";
export type SettingsSectionRow = { id: SettingsSectionId; group: number; label: string; icon: SettingsSectionIcon; line: string };
export type SettingsEntry = {
  kind: "section" | "setting" | "elsewhere";
  id: string;
  /** Empty for what stands outside Settings. */
  section: SettingsSectionId | "";
  label: string;
  words: readonly string[];
  /** It needs an account, and nobody is signed in. */
  locked?: boolean;
  where?: string;
};
type App = "survey" | "walkthru" | "plot";
export declare function settingsSections(app: App, who?: { signedIn?: boolean }): SettingsSectionRow[];
export declare function settingLabel(id: string, app?: "survey" | "walkthru" | "plot"): string;
export declare function settingsEntries(app: App, who?: { signedIn?: boolean; phone?: boolean }): SettingsEntry[];
export declare function isSettingsSection(id: string | null | undefined): boolean;
export declare function settingsSectionAsked(asked: string | null | undefined, sections: readonly SettingsSectionRow[]): SettingsSectionId;
export declare function settingsSectionByKey(key: string, id: SettingsSectionId, sections: readonly SettingsSectionRow[]): SettingsSectionId | null;
export declare function settingsSectionIcon(id: string): string | undefined;
