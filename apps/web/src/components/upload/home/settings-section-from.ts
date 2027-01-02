import { isSettingsSection, settingsSectionAsked, settingsSections, type SettingsSectionId } from "@/vendor/survey-home/settingsSections.js";

// Which sections there are, their names, order and icons come from Survey's
// settingsSections.js, which all three apps share (KAL-1088).
export type SettingsSection = SettingsSectionId;

const EVERY_SECTION = settingsSections("walkthru", { signedIn: true });

/** The section an address asks for (`?tab=`), old names too; null for none we know. */
export function settingsSectionFrom(asked: string | null | undefined): SettingsSection | null {
  return isSettingsSection(asked) ? settingsSectionAsked(asked, EVERY_SECTION) : null;
}
