import type { UserPreferences } from "@/lib/user-preferences";
import { fmtUpdated } from "./home-formatters";

export type TranscriptionModeOption = {
  id: UserPreferences["transcriptionMode"];
  label: string;
  disabled?: boolean;
};

export const MANAGE_ACCOUNT_INTRO_COPY =
  "See your plan, what it includes and your billing.";

export function settingsActionStatusLabel({
  dirty,
  pending,
  savedAt,
}: {
  dirty: boolean;
  pending: boolean;
  savedAt: Date | null;
}): string {
  if (pending) return "Saving...";
  if (dirty) return "Unsaved changes";
  if (savedAt) return `Saved ${fmtUpdated(savedAt.toISOString())}`;
  return "No changes";
}

export function transcriptionModeOptions(
  cloudAllowed: boolean,
): TranscriptionModeOption[] {
  return [
    { id: "auto", label: "Auto" },
    { id: "offline", label: "Offline" },
    { id: "cloud", label: "Cloud", disabled: !cloudAllowed },
  ];
}
