"use client";

import { GOOGLE_SAVE_FOLDER, GoogleDriveSaveError, saveToGoogleDrive } from "@/lib/google-drive";
import { connectDrive, driveConnectionStatus, isDriveError } from "@/lib/microsoft-drive";
import { openSignInTab } from "@/lib/sign-in-tab";
import { createClient } from "@/utils/supabase/client";
import { GoogleDriveLogo } from "./home/new-import-row";
import { saveTypes, type SaveFileType } from "./onedrive-save-dialog";
import { SaveToDriveWindow, driveProblem, type SaveChoices } from "./save-to-drive-window";

type GoogleFile = { bytes: Uint8Array; contentType: string };

/**
 * Save a file in My Drive › Walkthru, the one folder Google lets the app write
 * to (KAL-916), with the Google sign-in Google Drive import uses. Google keeps
 * a file whose name is in use; the new one gets a number.
 */
export function GoogleSaveDialog({ formats, choices, makeFile, onSaved, onClose }: {
  formats: ReadonlyArray<SaveFileType>;
  choices?: SaveChoices;
  makeFile: (format: string) => Promise<GoogleFile>;
  onSaved: (saved: { name: string; webUrl: string | null; place: string }) => void;
  onClose: () => void;
}) {
  return (
    <SaveToDriveWindow<string, GoogleFile>
      heading="Save to Google Drive"
      logo={<GoogleDriveLogo />}
      onClose={onClose}
      choices={choices}
      ask={{
        drive: "Google Drive",
        company: "Google",
        types: saveTypes(formats),
        start: [{ title: "My Drive", id: "root", save: true }, { title: GOOGLE_SAVE_FOLDER, id: "app", save: true }],
        connected: async () => {
          const status = await driveConnectionStatus(createClient(), "google");
          if (isDriveError(status)) throw new Error(status.error);
          return status.connected;
        },
        connect: async ({ signal }) => {
          // Opened during the press, so the browser allows it.
          const tab = openSignInTab("Google");
          try {
            const done = await connectDrive(createClient(), "google", { tab, cancelled: () => signal.aborted });
            if (!done.ok) throw new Error(done.error);
          } finally {
            tab?.close();
          }
        },
        make: makeFile,
        save: async (file, { name, signal }) => {
          try {
            const saved = await saveToGoogleDrive(createClient(), { ...file, name, signal });
            return { name: saved.name, url: saved.webViewLink };
          } catch (error) {
            if (error instanceof GoogleDriveSaveError && error.code) throw driveProblem(error.message, error.code);
            throw error;
          }
        },
        saved: ({ name, url, place }) => onSaved({ name, webUrl: url, place }),
        stops: true,
      }}
    />
  );
}
