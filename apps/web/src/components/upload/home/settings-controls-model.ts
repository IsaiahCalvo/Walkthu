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

export const MANAGE_ACCOUNT_INTRO_COPY =
  "Manage your plan, transcription access, and billing. Transcription availability and usage limits depend on account configuration.";

export function captureTranscriptionCopy(accountLabel: string) {
  return {
    accountSummary: `${accountLabel} account. Transcription availability and usage limits depend on account configuration.`,
    modeDescription:
      "Auto uses cloud transcription when available and can fall back to server-local processing when configured. Offline uses server-local processing only.",
    devicePackLabel: "Device-local pack",
    devicePackHint: "Not shipped",
    devicePackDescription:
      "Web Offline uses server-local processing, not this device.",
  };
}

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
  // The legacy preference is not evidence that a device-local pack is shipped.
  void status;

  return {
    installed: false,
    label: "Unavailable",
    description:
      "Walkthru does not currently ship a device-local transcription pack for web or mobile.",
  };
}
