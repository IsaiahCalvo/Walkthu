"use client";

import { GoogleSaveDialog } from "@/components/upload/google-save-dialog";
import { OneDriveSaveDialog } from "@/components/upload/onedrive-save-dialog";
import type { SaveChoices } from "@/components/upload/save-to-drive-window";
import type { WalkFileFormat } from "@/lib/walk-file-formats";
import type { FloorRecord } from "@/lib/walkthroughs";
import { usePdfChoices } from "./export-pdf-choices";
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
  const pdf = usePdfChoices(walkthroughId);
  const names = walkFileNames(floors, title, pdf.choice ?? undefined);
  const choices: SaveChoices = {
    label: "Pages",
    words: (type) => ({ pdf: pdf.words, pptx: "All pages and Nodes", xlsx: "All Nodes" })[type as WalkFileFormat],
    fixed: (type) => type !== "pdf",
    form: pdf.form,
  };
  const make = (format: string) => {
    if (format === "pdf" && !pdf.choice) throw new Error(pdf.problem ?? "Pick the pages first.");
    return files.make(format as WalkFileFormat, pdf.choice ?? undefined);
  };
  const formats = files.formats.map((format) => ({ ...format, name: names[format.value] }));
  if (drive === "google") {
    return (
      <GoogleSaveDialog
        formats={formats}
        choices={choices}
        makeFile={async (format) => make(format)}
        onSaved={({ name, place, webUrl }) => showSavedToast(name, "Google Drive", place, webUrl)}
        onClose={onClose}
      />
    );
  }
  return (
    <OneDriveSaveDialog
      heading="Save to OneDrive"
      formats={formats}
      choices={choices}
      makeFile={async (format) => (await make(format)).bytes}
      onSaved={({ name, place, webUrl }) => showSavedToast(name, "OneDrive", place === "OneDrive" ? null : place, webUrl)}
      onClose={onClose}
    />
  );
}
