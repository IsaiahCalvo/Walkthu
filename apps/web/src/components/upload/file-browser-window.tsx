"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_BODY, DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_INPUT, DIALOG_TITLE, buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { desktopDrive } from "@/lib/desktop/desktop-app";
import { fileListsFor } from "@/lib/file-lists";
import { GoogleDriveSaveError, openGooglePdf } from "@/lib/google-drive";
import { hasGooglePicker, pickInGoogle } from "@/lib/google-picker";
import { GOOGLE_OFFLINE, OFFLINE, connectDrive, driveCall, isDriveError, openDrivePdf, type DriveProvider } from "@/lib/microsoft-drive";
import { nativeShellSignIn } from "@/lib/native-shell-window";
import { createClient } from "@/utils/supabase/client";
import { driveSource, type DrivePick } from "@/vendor/survey-home/driveSource.js";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { mountFileBrowser, warmPlace, type FileProblem } from "@/vendor/survey-home/fileBrowser.js";
import type { KeptLists } from "@/vendor/survey-home/keptLists.js";
import { logoExcel, logoGoogleDrive, logoOneDrive, logoPdf, logoSharePoint, logoVisio, type BrandLogoPicture } from "@/vendor/survey-look/brandLogos";
import { iconChevronLeft, iconClock, iconClose, iconFolder, iconSearch, iconUsers, type SuiteIconShape } from "@/vendor/survey-look/suiteIcons";
import { MicrosoftCodeBox } from "./microsoft-code-box";

const svg = ({ box, body }: SuiteIconShape, size: number) => `<svg width="${size}" height="${size}" viewBox="${box}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const logo = ({ src }: BrandLogoPicture, size: number) => `<img src="${src}" width="${size}" height="${size}" alt="" draggable="false">`;
const ICONS = {
  recent: svg(iconClock, 16), onedrive: logo(logoOneDrive, 18), shared: svg(iconUsers, 16), sharepoint: logo(logoSharePoint, 18), google: logo(logoGoogleDrive, 18),
  folder: svg(iconFolder, 18), site: logo(logoSharePoint, 18), pdf: svg(logoPdf, 20), excel: logo(logoExcel, 20), visio: logo(logoVisio, 20),
  search: svg(iconSearch, 14), back: svg(iconChevronLeft, 16), clear: svg(iconClose, 12),
};
const DRIVES: Record<string, { company: string; name: string }> = {
  microsoft: { company: "Microsoft", name: "OneDrive and SharePoint" }, google: { company: "Google", name: "Google Drive" },
};
const providerOf = (drive: string): DriveProvider => (drive === "google" ? "google" : "msgraph");

const call = async (action: string, body: Record<string, unknown>) => {
  const answer = await driveCall<Record<string, unknown>>(createClient(), action, body);
  return isDriveError(answer) && (answer.error === OFFLINE || answer.error === GOOGLE_OFFLINE) ? { ...answer, trouble: "offline" } : answer;
};
const fileSource = (options: Parameters<typeof driveSource>[1] = {}) => driveSource(call, { macros: true, ...options });

/** The first list of each connected drive, read before the window opens. */
export function warmFileLists(kept: KeptLists, { microsoft, google }: { microsoft: boolean; google: boolean }) {
  const source = { ...fileSource(), kept };
  return Promise.all([microsoft && warmPlace(source, "recent"), google && warmPlace(source, "google")]);
}

const refusal = (message: string, code?: string | null): FileProblem => {
  const problem: FileProblem = new Error(message);
  if (code === "reconnect" || code === "not_connected") {
    problem.kind = "connect";
    problem.again = code === "reconnect";
  }
  return problem;
};

/** The picked file itself. A sign-in that has ended asks for a new one in the window. */
async function fetchPick(file: DrivePick): Promise<File> {
  if (file.provider === "google") {
    try {
      return await openGooglePdf(createClient(), { id: file.itemId, name: file.name });
    } catch (error) {
      throw error instanceof GoogleDriveSaveError ? refusal(error.message, error.code) : error;
    }
  }
  const got = await openDrivePdf(createClient(), file);
  if (isDriveError(got)) throw refusal(got.error, got.code);
  return got;
}

export type FileBrowserStart = "recent" | "mine" | "shared" | "sites" | "google";

/**
 * Open a file from OneDrive, SharePoint or Google Drive (KAL-1082): the one
 * window all three apps share (fileBrowser.js), in Walkthru's dialog, over the
 * account's Microsoft and Google sign-ins on the server.
 */
export function FileBrowserWindow({ start = "recent", userId, intoName, onPicked, onClose }: {
  start?: FileBrowserStart;
  /** Whose lists. */
  userId?: string | null;
  /** The project the file is added to. */
  intoName?: string;
  /** Takes the file in. The window waits for it; the words it answers say why it was refused. */
  onPicked: (file: File) => unknown;
  onClose: () => void;
}) {
  const latest = useRef({ onPicked, onClose });
  useLayoutEffect(() => {
    latest.current = { onPicked, onClose };
  });
  const body = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const view = useRef<ReturnType<typeof mountFileBrowser> | null>(null);
  const attempt = useRef(0); // the newest press of Connect; an older one stops waiting
  const pressAgain = useRef<(() => void) | null>(null);
  const stopWaiting = useRef<(() => void) | null>(null);
  const [help, setHelp] = useState<{ host: HTMLElement; drive: string } | null>(null);
  const [waiting, setWaiting] = useState(false);
  /** The file is on its way from the drive. Once it is here the window may close: it comes in all the same. */
  const [fetching, setFetching] = useState(false);
  const [aside, setAside] = useState(false); // Google's own window is up
  const kept = useMemo(() => fileListsFor(userId), [userId]);

  useLayoutEffect(() => {
    const open = async (file: DrivePick) => {
      setFetching(true);
      try {
        const got = await fetchPick(file);
        setFetching(false);
        const refused = await latest.current.onPicked(got);
        if (typeof refused === "string" && refused) throw new Error(refused);
      } finally {
        setFetching(false);
      }
    };
    const picker = hasGooglePicker();
    const mounted = mountFileBrowser<DrivePick>({ body: body.current!, foot: foot.current! }, {
      ...fileSource({
        googleNote: picker ? undefined : "Files already shared with your Kal Voe apps show here. For another one, download it from Google Drive and choose it from this device.",
        browseGoogle: picker ? {
          label: "Browse Google Drive",
          run: async () => {
            let picked: DrivePick | null;
            try {
              picked = await pickInGoogle(createClient(), { onShown: () => setAside(true) });
            } catch (error) {
              throw error instanceof GoogleDriveSaveError ? refusal(error.message, error.code) : error;
            } finally {
              setAside(false);
            }
            return picked ? open(picked) : false;
          },
        } : null,
      }),
      start,
      kept,
      open,
      // Called inside the press, so the browser lets the sign-in tab open.
      connect: (drive, { signal }) => new Promise<boolean>((resolve, reject) => {
        const press = () => {
          const mine = (attempt.current += 1);
          setWaiting(true);
          void connectDrive(createClient(), providerOf(drive), { cancelled: () => signal.aborted || attempt.current !== mine }).then((done) => {
            if (attempt.current !== mine) return;
            setWaiting(false);
            if (signal.aborted) resolve(false);
            else if (done.ok) resolve(true);
            else reject(new Error(done.error));
          }, reject);
        };
        pressAgain.current = press;
        stopWaiting.current = () => {
          attempt.current += 1;
          setWaiting(false);
          resolve(false);
        };
        press();
      }),
      connectHelp: (host, drive) => {
        setHelp({ host, drive });
        return () => setHelp(null);
      },
      drives: DRIVES,
      kinds: "PDF, Excel or Visio",
      kindWords: { folder: "Folder", site: "Site", pdf: "PDF", excel: "Excel workbook", visio: "Visio drawing" },
      icons: ICONS,
      note: "Walkthru opens a copy. The original stays as it is.",
      words: (error, fallback) => failureWords(fallback, error),
      close: () => latest.current.onClose(),
      classes: { button: buttonClass("ghost"), primary: buttonClass("primary"), field: DIALOG_INPUT },
    });
    view.current = mounted;
    return () => {
      attempt.current += 1;
      view.current = null;
      mounted.destroy();
    };
  }, [kept, start]);

  const heading = intoName ? `Add a file to ${intoName}` : "Open a file";
  const company = help ? DRIVES[help.drive].company : "";
  // The phone and desktop apps wait for the sign-in themselves: only a browser's tab can be lost.
  const inTab = !desktopDrive() && !nativeShellSignIn();
  return createPortal(
    <DialogScrim
      onClose={onClose}
      // Back clears a search, then goes one folder up, then shuts the window.
      onBack={() => {
        if (!view.current?.back()) onClose();
      }}
      busy={fetching}
      className="z-[1000]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !fetching) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={heading} data-file-browser="" data-own-glide="" data-set-aside={aside ? "" : undefined}
        className={`${DIALOG_CARD} flex max-h-[calc(100dvh-32px)] max-w-[720px] flex-col`}>
        <div className={`${DIALOG_HEAD} shrink-0`}>
          <p className={`${DIALOG_TITLE} min-w-0 truncate`}>{heading}</p>
          <DialogCloseButton onClick={onClose} disabled={fetching} touchTarget />
        </div>
        <div ref={body} className={`${DIALOG_BODY} -mt-1 min-h-0 overflow-y-auto pt-1`} />
        <div ref={foot} className={`${DIALOG_FOOT} shrink-0`} />
        {help ? createPortal(
          <>
            {waiting && inTab ? (
              <p className="mt-3 text-[12px] text-[var(--ink-muted)]">
                Say yes on the {company} page. Walkthru finishes on its own. Closed it?{" "}
                <button type="button" className="cursor-pointer underline underline-offset-2 hover:text-[var(--ink)]" onClick={() => pressAgain.current?.()}>Open it again</button>
              </p>
            ) : null}
            {help.drive === "microsoft" ? <MicrosoftCodeBox onDone={() => {
              stopWaiting.current?.();
              view.current?.connected();
            }} /> : null}
          </>, help.host) : null}
      </div>
    </DialogScrim>,
    document.body,
  );
}
