// Walkthru's types for Survey's settingsSections.js (copied byte for byte; see README.md).
export type SettingsSectionId =
  | "general" | "security" | "annotations" | "nodes" | "capture"
  | "connected-services" | "sync" | "subscription" | "company" | "privacy";
export type SettingsSectionIcon =
  | "settings" | "shieldCheck" | "annotations" | "node" | "mic"
  | "formatHyperlink" | "sync" | "creditCard" | "users" | "lock";
export type SettingsSectionRow = { id: SettingsSectionId; label: string; icon: SettingsSectionIcon };
export declare function settingsSections(app: "survey" | "walkthru" | "plot", who?: { signedIn?: boolean; company?: boolean }): SettingsSectionRow[];
export declare function settingsSectionAsked(asked: string | null | undefined, sections: readonly SettingsSectionRow[]): SettingsSectionId;
export declare function settingsSectionByKey(key: string, id: SettingsSectionId, sections: readonly SettingsSectionRow[]): SettingsSectionId | null;
