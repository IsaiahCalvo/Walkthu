// Walkthru's types for Survey's settingsWindow.js (copied byte for byte; see README.md).
import type { SettingsEntry, SettingsSectionId, SettingsSectionRow } from "./settingsSections";
/** A word beside a setting or a section; `bad` is red. */
export type SettingsWord = string | { text: string; bad?: boolean };
export type SettingsWindowOptions = {
  app: "survey" | "walkthru" | "plot";
  sections: readonly SettingsSectionRow[];
  entries: readonly SettingsEntry[];
  icon: (name: string, size: number) => SVGElement;
  shown: SettingsSectionId;
  /** Somebody asked for `shown`: a phone goes straight to it. */
  asked?: boolean;
  onSection: (id: SettingsSectionId) => void;
  onClose: () => void;
  value?: (settingId: string) => SettingsWord;
  state?: (sectionId: SettingsSectionId) => SettingsWord;
  signIn?: () => void;
  sectionIcon?: (sectionId: string) => string;
};
export type SettingsWindow = {
  page: HTMLElement;
  show(id: SettingsSectionId, setting?: string): void;
  update(next: { sections?: readonly SettingsSectionRow[]; entries?: readonly SettingsEntry[] }): void;
  refresh(): void;
  back(): boolean;
  escape(): boolean;
  focus(): void;
  destroy(): void;
};
export declare function settingsIcon(shape: { box: string; body: string }, size: number): SVGElement;
export declare function mountSettings(root: HTMLElement, o: SettingsWindowOptions): SettingsWindow;
