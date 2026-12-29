"use client";

import { useState } from "react";
import { lateWindow } from "@/components/late-window";
import type { FloorRecord } from "@/lib/walkthroughs";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import type { WalkFileFormat } from "@/lib/walk-file-formats";
import { showSavedToast } from "./saved-to-drive-toast";
import { CloudUploadRowIcon, SHARE_MENU_ROW } from "./share-menu-icons";
import { useWalkFiles } from "./use-walk-files";
import { walkFileNames } from "./walk-file-names";

// Loaded on first use: it brings the Microsoft and database clients.
const OneDriveSaveDialog = lateWindow(() => import("@/components/upload/onedrive-save-dialog").then((m) => m.OneDriveSaveDialog), "Couldn’t open OneDrive");

/**
 * Save to OneDrive… (flag `onedrive`): one row and one window, as in Survey
 * and Plot. The window asks for the format (the marked-up PDF, the
 * PowerPoint or the Excel node list), the name and the folder.
 */
export function SaveToOneDriveItem({ walkthroughId, floors, activeFloorId, title, onDone }: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
  /** The file is saved: the menu closes, as after every other export. */
  onDone?: () => void;
}) {
  const on = useCloudFilesOn();
  const files = useWalkFiles({ walkthroughId, title, floors, activeFloorId });
  const [open, setOpen] = useState(false);
  if (!on) return null;
  const names = walkFileNames(floors, title);

  return (
    <div className="text-xs">
      <button type="button" role="menuitem" className={SHARE_MENU_ROW}
        onClick={() => setOpen(true)}>
        <CloudUploadRowIcon />
        Save to OneDrive…
      </button>
      {open ? (
        <OneDriveSaveDialog
          heading="Save to OneDrive"
          defaultName={names[files.formats[0]!.value]}
          formats={files.formats.map((format) => ({ ...format, name: names[format.value] }))}
          makeFile={async (format) => (await files.make(format as WalkFileFormat)).bytes}
          onSaved={({ name, webUrl, place }) => {
            showSavedToast(name, "OneDrive", place === "OneDrive" ? null : place, webUrl);
            onDone?.();
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
