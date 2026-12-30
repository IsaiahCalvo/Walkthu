"use client";

import { GoogleSaveDialog } from "@/components/upload/google-save-dialog";
import { OneDriveSaveDialog } from "@/components/upload/onedrive-save-dialog";
import type { WalkFileFormat } from "@/lib/walk-file-formats";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { SaveDrive } from "./save-to-drive-rows";
import { showSavedToast } from "./saved-to-drive-toast";
import { useWalkFiles } from "./use-walk-files";
import { walkFileNames } from "./walk-file-names";

/**
 * Save to OneDrive or Google Drive for the open walk: the marked-up PDF, the
 * PowerPoint or the Excel node list. It stands on its own once a row of the
 * Share menu opened it, so the menu closes, as it does behind Export PDF.
 */
export function SaveWalkToDrive({ drive, walkthroughId, floors, activeFloorId, title, onClose }: {
  drive: SaveDrive;
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  onClose: () => void;
}) {
  const files = useWalkFiles({ walkthroughId, title, floors, activeFloorId });
  const names = walkFileNames(floors, title);
  const formats = files.formats.map((format) => ({ ...format, name: names[format.value] }));
  if (drive === "google") {
    return (
      <GoogleSaveDialog
        formats={formats}
        makeFile={(format) => files.make(format as WalkFileFormat)}
        onSaved={({ name, place, webUrl }) => showSavedToast(name, "Google Drive", place, webUrl)}
        onClose={onClose}
      />
    );
  }
  return (
    <OneDriveSaveDialog
      heading="Save to OneDrive"
      formats={formats}
      makeFile={async (format) => (await files.make(format as WalkFileFormat)).bytes}
      onSaved={({ name, place, webUrl }) => showSavedToast(name, "OneDrive", place === "OneDrive" ? null : place, webUrl)}
      onClose={onClose}
    />
  );
}
