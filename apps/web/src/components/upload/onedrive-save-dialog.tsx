"use client";

import {
  SAVE_FOLDER,
  SHAREPOINT_SITES,
  browseDrive,
  childFolder,
  connectMicrosoft,
  isDriveError,
  isSharePointDirectory,
  microsoftStatus,
  saveToOneDrive,
  type DriveListing,
} from "@/lib/microsoft-drive";
import { createClient } from "@/utils/supabase/client";
import type { SavePlace, SaveSource } from "@/vendor/survey-home/saveToDrive.js";
import { OneDriveLogo } from "./home/new-import-row";
import { MicrosoftCodeBox } from "./microsoft-code-box";
import { SaveToDriveWindow, driveProblem, type SaveChoices } from "./save-to-drive-window";

/** Where a file can go: the server's own name for the folder. */
type Place = SavePlace<string>;

const place = (folder: string, title: string): Place => ({ title, id: folder, save: !isSharePointDirectory(folder) });
const TOP = place("", "OneDrive");
const SITES: Place = { ...place(SHAREPOINT_SITES, "SharePoint"), search: true };
const SOURCES: SaveSource<string>[] = [
  { id: "mine", label: "My files", place: TOP },
  { id: "sites", label: "SharePoint", place: SITES },
  { id: "link", label: "Shared link", link: true },
];

async function look(request: { folder?: string; search?: string; folderLink?: string }): Promise<DriveListing> {
  const found = await browseDrive(createClient(), request);
  if (isDriveError(found)) {
    if (found.code === "not_pdf") throw new Error("That link is to a file. Paste a link to a folder.");
    throw driveProblem(found.error, found.code);
  }
  return found;
}

async function browse({ id: folder }: Place, { search }: { search: string }): Promise<Place[]> {
  const { folders, places } = await look({ folder, ...(folder === SHAREPOINT_SITES && search ? { search } : {}) });
  return [
    ...folders.map((name) => place(childFolder(folder, name), name)),
    // Folders shared with you stand after your own. The sites have a button of their own.
    ...places.filter((each) => folder !== "" || (each.kind !== "sites" && !isSharePointDirectory(each.folder)))
      .map((each) => place(each.folder, each.name)),
  ];
}

async function openLink(url: string): Promise<Place> {
  const found = await look({ folder: "", folderLink: url });
  if (found.file) throw new Error("That link is to a file. Paste a link to a folder.");
  return place(found.folder ?? "", found.name || "Shared folder");
}

export type SaveFileType = { value: string; label: string; name: string };

/** The types as the window's buttons: "PowerPoint (.pptx)" is PowerPoint, its ending sits by the name. */
export function saveTypes(formats: ReadonlyArray<SaveFileType>) {
  return formats.map(({ value, label, name }) => {
    const ending = /\.[a-z0-9]+$/i.exec(name)?.[0] ?? "";
    return { id: value, label: label.replace(/ \(.*\)$/, ""), name: name.slice(0, name.length - ending.length), ending };
  });
}

type Saved = { name: string; webUrl: string | null };

/**
 * Save a file to a folder you pick in OneDrive, SharePoint or Teams. It opens
 * where the last save went (OneDrive › Walkthru the first time). A name that is
 * in use asks: Save a copy, or Overwrite. `saveFile` does its own save (the live
 * Excel workbook) and can't be stopped halfway, so nothing closes the window
 * while it runs.
 */
export function OneDriveSaveDialog({ heading, formats, choices, makeFile, saveFile, onSaved, onClose }: {
  heading: string;
  /** The files to pick from, each with the name it starts as. */
  formats: ReadonlyArray<SaveFileType>;
  choices?: SaveChoices;
  /** Makes the picked file, once Save is pressed. */
  makeFile?: (format: string) => Promise<Uint8Array>;
  saveFile?: (destination: { name: string; folder: string }) => Promise<Saved | { error: string; code?: string }>;
  onSaved: (saved: Saved & { place: string }) => void;
  onClose: () => void;
}) {
  return (
    <SaveToDriveWindow<string, { bytes?: Uint8Array }>
      heading={heading}
      logo={<OneDriveLogo />}
      onClose={onClose}
      choices={choices}
      help={(done) => <MicrosoftCodeBox onDone={done} />}
      ask={{
        drive: "OneDrive",
        company: "Microsoft",
        types: saveTypes(formats),
        start: [TOP, place(SAVE_FOLDER, SAVE_FOLDER)],
        keep: "walkthru",
        sources: SOURCES,
        browse,
        openLink,
        connected: async () => {
          const status = await microsoftStatus(createClient());
          if (isDriveError(status)) throw new Error(status.error);
          return status.connected;
        },
        connect: async ({ signal }) => {
          const done = await connectMicrosoft(createClient(), { cancelled: () => signal.aborted });
          if (!done.ok) throw new Error(done.error);
        },
        make: async (format) => (makeFile ? { bytes: await makeFile(format) } : {}),
        save: async ({ bytes }, { name, place: to, taken, signal }) => {
          const saved = saveFile
            ? await saveFile({ name, folder: to.id })
            : await saveToOneDrive(createClient(), { name, folder: to.id, bytes: bytes!, taken, signal });
          if (isDriveError(saved)) throw driveProblem(saved.error, saved.code);
          return { name: saved.name, url: saved.webUrl };
        },
        saved: ({ name, url, place: title }) => onSaved({ name, webUrl: url, place: title }),
        stops: !saveFile,
      }}
    />
  );
}
