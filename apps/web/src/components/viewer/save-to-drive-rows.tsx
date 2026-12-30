"use client";

import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { CloudUploadRowIcon, DriveUploadRowIcon, SHARE_MENU_ROW } from "./share-menu-icons";

export type SaveDrive = "onedrive" | "google";

/** Save to OneDrive… and Save to Google Drive… A guest has no account to connect them to. */
export function SaveToDriveRows({ onPick }: { onPick: (drive: SaveDrive) => void }) {
  const on = useCloudFilesOn();
  if (!on) return null;
  return (
    <>
      <button type="button" role="menuitem" className={SHARE_MENU_ROW} onClick={() => onPick("onedrive")}>
        <CloudUploadRowIcon />
        Save to OneDrive…
      </button>
      <button type="button" role="menuitem" className={SHARE_MENU_ROW} onClick={() => onPick("google")}>
        <DriveUploadRowIcon />
        Save to Google Drive…
      </button>
    </>
  );
}
