import type { UserPreferences } from "@/lib/user-preferences";
import { fmtUpdated } from "./home-formatters";

export type TranscriptionModeOption = {
  id: UserPreferences["transcriptionMode"];
  label: string;
  disabled?: boolean;
};

export type OfflinePackStatusCopy = {
  installed: boolean;
  label: string;
  description: string;
};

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

export function offlinePackStatusCopy(
  status: UserPreferences["offlineTranscriptionPack"],
): OfflinePackStatusCopy {
  const installed = status === "installed";

  return {
    installed,
    label: installed ? "Installed on a device" : "Not installed",
    description: installed
      ? "Offline transcription can run on the device that has the pack."
      : "Use the mobile app to install the offline pack.",
  };
}
