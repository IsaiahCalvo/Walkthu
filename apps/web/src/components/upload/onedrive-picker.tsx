"use client";

import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_CARD,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_SCRIM,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "@/components/dialog-look";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/utils/supabase/client";
import {
  browseDrive,
  childFolder,
  connectMicrosoft,
  formatDriveSize,
  isDriveError,
  microsoftStatus,
  openDrivePdf,
  parentFolder,
  type DriveFile,
  type DriveListing,
} from "@/lib/microsoft-drive";
import { MicrosoftCodeBox } from "./microsoft-code-box";

type View =
  | { kind: "checking" }
  | { kind: "connect"; error?: string }
  | { kind: "connecting" }
  | { kind: "list"; listing: DriveListing; folder: string; title: string; search?: string }
  | { kind: "busy"; text: string }
  | { kind: "error"; error: string; reconnect?: boolean };

/**
 * Open a plan PDF from OneDrive, SharePoint or Teams. Uses the Microsoft
 * sign-in the person already gave Survey (same account, same database); if
 * there is none yet, Connect Microsoft opens Microsoft's consent page.
 */
export function OneDrivePicker({ onPicked, onClose }: { onPicked: (file: File) => void; onClose: () => void }) {
  const [view, setView] = useState<View>({ kind: "checking" });
  const [search, setSearch] = useState("");
  const [link, setLink] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  // The newest PDFs the sign-in reaches, shown above the folders as Survey's
  // picker and Microsoft's own do. Asked once; a refusal hides the list only.
  const [recent, setRecent] = useState<DriveFile[] | null>(null);
  const listed = view.kind === "list";

  // Kept in refs so a parent re-render never reloads the listing.
  const onPickedRef = useRef(onPicked);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onPickedRef.current = onPicked;
    onCloseRef.current = onClose;
  });

  const pick = useCallback(async (file: DriveFile) => {
    setView({ kind: "busy", text: `Getting ${file.name}…` });
    const got = await openDrivePdf(createClient(), file);
    if (isDriveError(got)) {
      setView({ kind: "error", error: got.error, reconnect: got.code === "reconnect" });
      return;
    }
    onPickedRef.current(got);
    onCloseRef.current();
  }, []);

  const load = useCallback(async (request: { folder?: string; search?: string; folderLink?: string }, title: string) => {
    setView({ kind: "busy", text: request.search ? "Searching…" : "Opening…" });
    const res = await browseDrive(createClient(), request);
    if (isDriveError(res)) {
      setView({ kind: "error", error: res.error, reconnect: res.code === "reconnect" || res.code === "not_connected" });
      return;
    }
    if (res.file) {
      await pick(res.file);
      return;
    }
    const folder = res.folder ?? request.folder ?? "";
    setView({ kind: "list", listing: res, folder, title: res.name || title, search: request.search });
  }, [pick]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const status = await microsoftStatus(createClient());
      if (!live) return;
      if (isDriveError(status)) {
        setView({ kind: "error", error: status.error });
        return;
      }
      setEmail(status.email);
      if (!status.connected) setView({ kind: "connect" });
      else void load({ folder: "" }, "OneDrive");
    })();
    return () => {
      live = false;
    };
  }, [load]);

  useEffect(() => {
    if (!listed || recent) return;
    let live = true;
    void browseDrive(createClient(), { search: "", recent: true }).then((res) => {
      if (live) setRecent(!isDriveError(res) && Array.isArray(res.files) ? res.files : []);
    });
    return () => {
      live = false;
    };
  }, [listed, recent]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function connect() {
    setView({ kind: "connecting" });
    const result = await connectMicrosoft(createClient());
    if (!result.ok) setView({ kind: "connect", error: result.error });
    else void load({ folder: "" }, "OneDrive");
  }

  // A code typed here finished the sign-in. While Connect is still waiting it
  // sees that on its own; from any other view, open the files now.
  function codeDone() {
    if (view.kind !== "connecting") void load({ folder: "" }, "OneDrive");
  }

  const row = "flex min-h-9 w-full cursor-pointer pointer-coarse:min-h-11 items-center gap-2.5 border-b px-[18px] py-2 text-left text-[13px] [&>svg]:h-3.5 [&>svg]:w-3.5";
  const head = "border-b px-[18px] pb-1.5 pt-3 text-[11px] font-semibold";
  const atTop = view.kind === "list" && !view.search && view.folder === "";
  const fileRow = (f: DriveFile, keyPrefix = "") => (
    <button key={keyPrefix + f.itemId} type="button" className={row} style={{ borderColor: "var(--rule)" }} onClick={() => void pick(f)}>
      <FileIcon />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{f.name}</span>
        {f.where ? (
          <span className="block truncate text-[11px]" style={{ color: "var(--ink-quiet)" }}>
            {f.where}
          </span>
        ) : null}
      </span>
      <span className="text-[11px] tabular-nums" style={{ color: "var(--ink-quiet)" }}>
        {formatDriveSize(f.size)}
      </span>
    </button>
  );

  return createPortal(
    <div
      className={`${DIALOG_SCRIM} z-[1000]`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Open a plan from OneDrive or SharePoint"
        className={`${DIALOG_CARD} flex max-h-[80vh] max-w-[520px] flex-col`}
      >
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <p className={DIALOG_TITLE}>Open from OneDrive or SharePoint</p>
            {email ? (
              <p className={`${DIALOG_SUB} truncate`}>
                {email}
              </p>
            ) : null}
          </div>
          <DialogCloseButton onClick={onClose} touchTarget />
        </div>

        {view.kind === "checking" || view.kind === "busy" ? (
          <p className="px-[18px] py-10 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
            {view.kind === "busy" ? view.text : "Checking your Microsoft sign-in…"}
          </p>
        ) : null}

        {view.kind === "connecting" ? (
          <div className="px-[18px] py-8 text-center">
            <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
              Say yes on the Microsoft page in the new tab. Walkthru finishes on its own.
            </p>
            <MicrosoftCodeBox onDone={codeDone} />
          </div>
        ) : null}

        {view.kind === "connect" ? (
          <div className="px-[18px] py-8 text-center">
            <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
              Connect Microsoft once to your {SUITE_ACCOUNT_NAME}, and Walkthru can open your files.
            </p>
            {view.error ? (
              <p role="alert" className="mt-3 text-[12px]" style={{ color: "var(--danger-text)" }}>
                {view.error}
              </p>
            ) : null}
            <button
              type="button"
              onClick={connect}
              className={`mt-4 ${buttonClass("primary", "md")}`}
            >
              Connect Microsoft
            </button>
            <MicrosoftCodeBox onDone={codeDone} />
          </div>
        ) : null}

        {view.kind === "error" ? (
          <div className="px-[18px] py-8 text-center">
            <p role="alert" className="text-[13px]">
              {view.error}
            </p>
            <button
              type="button"
              onClick={() => (view.reconnect ? void connect() : void load({ folder: "" }, "OneDrive"))}
              className={`mt-4 ${buttonClass("primary", "md")}`}
            >
              {view.reconnect ? "Connect Microsoft again" : "Try again"}
            </button>
            {view.reconnect ? <MicrosoftCodeBox onDone={codeDone} /> : null}
          </div>
        ) : null}

        {view.kind === "list" ? (
          <>
            <form
              className="flex gap-[5px] border-b border-[var(--rule)] px-[18px] pb-3"
              onSubmit={(e) => {
                e.preventDefault();
                const text = search.trim();
                if (text) void load({ search: text }, `Search: ${text}`);
              }}
            >
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PDFs in OneDrive, SharePoint and Teams"
                aria-label="Search PDFs"
                className={`${DIALOG_INPUT} flex-1`}
              />
              <button type="submit" className={buttonClass("ghost", "md")}>
                Search
              </button>
            </form>
            {/* At the top with Recent showing, the list's own headings name the place. */}
            {atTop && recent?.length ? null : (
              <div className="flex h-9 items-center gap-2 px-[18px] text-[12px]" style={{ color: "var(--ink-muted)" }}>
                {view.search || parentFolder(view.folder) !== null ? (
                  <button
                    type="button"
                    onClick={() => void load({ folder: view.search ? "" : (parentFolder(view.folder) ?? "") }, "OneDrive")}
                    className={buttonClass("ghost", "xs")}
                  >
                    Back
                  </button>
                ) : null}
                <span className="truncate">{view.title}</span>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto border-t" style={{ borderColor: "var(--rule)" }}>
              {atTop && recent?.length ? (
                <>
                  <p className={head} style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}>
                    Recent
                  </p>
                  {recent.map((f) => fileRow(f, "recent-"))}
                  <p className={head} style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}>
                    {view.title}
                  </p>
                </>
              ) : null}
              {view.listing.places.map((p) => (
                <button key={p.folder} type="button" className={row} style={{ borderColor: "var(--rule)" }} onClick={() => void load({ folder: p.folder }, p.name)}>
                  <LinkIcon />
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
              {view.listing.folders.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={row}
                  style={{ borderColor: "var(--rule)" }}
                  onClick={() => void load({ folder: childFolder(view.folder, name) }, name)}
                >
                  <FolderIcon />
                  <span className="truncate">{name}</span>
                </button>
              ))}
              {view.listing.files.map((f) => fileRow(f))}
              {!view.listing.places.length && !view.listing.folders.length && !view.listing.files.length ? (
                <p className="px-[18px] py-8 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
                  No folders or PDFs here.
                </p>
              ) : null}
            </div>
            <form
              className="flex gap-[5px] border-t border-[var(--rule)] px-[18px] py-3"
              onSubmit={(e) => {
                e.preventDefault();
                const pasted = link.trim();
                if (pasted) void load({ folderLink: pasted }, "Shared link");
              }}
            >
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="Or paste a SharePoint or Teams link"
                aria-label="SharePoint or Teams link"
                className={`${DIALOG_INPUT} flex-1`}
              />
              <button type="submit" className={buttonClass("ghost", "md")}>
                Open
              </button>
            </form>
          </>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

function LineIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ color: "var(--ink-muted)" }}
    >
      {children}
    </svg>
  );
}

function FileIcon() {
  return (
    <LineIcon>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </LineIcon>
  );
}

function FolderIcon() {
  return (
    <LineIcon>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </LineIcon>
  );
}

function LinkIcon() {
  return (
    <LineIcon>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </LineIcon>
  );
}
