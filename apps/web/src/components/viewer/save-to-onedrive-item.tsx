"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { safeHttpsUrl } from "@/lib/safe-https-url";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { WalkFileFormat } from "@/lib/walk-file-formats";
import { CloudUploadRowIcon, SHARE_MENU_ROW } from "./share-menu-icons";
import { useWalkFiles } from "./use-walk-files";
import { walkFileNames } from "./walk-file-names";

// Loaded on first use: it brings the Microsoft and database clients.
const OneDriveSaveDialog = dynamic(() => import("@/components/upload/onedrive-save-dialog").then((m) => m.OneDriveSaveDialog), { ssr: false });

/**
 * Save to OneDrive… (flag `onedrive`): one row and one window, as in Survey
 * and Plot. The window asks for the format (the marked-up PDF, the
 * PowerPoint or the Excel node list), the name and the folder.
 */
export function SaveToOneDriveItem({ walkthroughId, floors, activeFloorId, title }: {
  walkthroughId: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  title: string;
}) {
  const on = useWebFeatureOn("onedrive");
  const files = useWalkFiles({ walkthroughId, title, floors, activeFloorId });
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<{ name: string; webUrl: string | null; place: string } | null>(null);
  if (!on) return null;
  const names = walkFileNames(floors, activeFloorId, title);
  const savedUrl = safeHttpsUrl(saved?.webUrl);

  return (
    <div className="text-xs">
      <button type="button" role="menuitem" className={SHARE_MENU_ROW}
        onClick={() => {
          setSaved(null);
          setOpen(true);
        }}>
        <CloudUploadRowIcon />
        Save to OneDrive…
      </button>
      {open ? (
        <OneDriveSaveDialog
          heading="Save to OneDrive"
          defaultName={names[files.formats[0]!.value]}
          formats={files.formats.map((format) => ({ ...format, name: names[format.value] }))}
          makeFile={async (format) => (await files.make(format as WalkFileFormat)).bytes}
          onSaved={setSaved}
          onClose={() => setOpen(false)}
        />
      ) : null}
      {saved ? (
        <p role="status" className="px-2.5 pb-1 text-[var(--text-muted)]">
          Saved in {saved.place} as{" "}
          {savedUrl ? (
            <a href={savedUrl} target="_blank" rel="noreferrer" className="break-all underline">{saved.name}</a>
          ) : (
            <span className="break-all">{saved.name}</span>
          )}
        </p>
      ) : null}
    </div>
  );
}
