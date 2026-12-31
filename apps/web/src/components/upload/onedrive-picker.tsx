"use client";

import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_CARD,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/utils/supabase/client";
import {
  browseDrive,
  SHAREPOINT_SITES,
  isSharePointDirectory,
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
import { TOO_LARGE_FILE } from "@/lib/plan-file-words";
import { DRIVE_ROW, DriveViews, FileIcon, LineIcon, placeInView, type DriveView } from "./drive-views";
import { MicrosoftCodeBox } from "./microsoft-code-box";
import { MicrosoftConnectStep } from "./microsoft-connect-step";
import { ClearSearch } from "@/components/clear-search";
import { useTryAgainWhenBack } from "@/components/try-again-button";

type View =
  | { kind: "checking" }
  | { kind: "connect"; error?: string }
  | { kind: "connecting" }
  | { kind: "list"; listing: DriveListing; folder: string; title: string; search?: string }
  | { kind: "busy"; text: string }
  | { kind: "error"; error: string; reconnect?: boolean; again?: () => void; pick?: true };

/**
 * Open a plan PDF from OneDrive, SharePoint or Teams. Uses the Microsoft
 * sign-in the person already gave Survey (same account, same database); if
 * there is none yet, Connect Microsoft opens Microsoft's consent page.
 */
export function OneDrivePicker({ onPicked, onClose, connectLabel = "Connect Microsoft", signInTab }: {
  onPicked: (file: File) => void;
  onClose: () => void;
  connectLabel?: string;
  /** The click that opened this dialog already opened the sign-in tab (null: the browser blocked it). */
  signInTab?: Window | null;
}) {
  const [view, setView] = useState<View>({ kind: signInTab === undefined ? "checking" : "connecting" });
  const [scope, setScope] = useState<DriveView>("all");
  const [filter, setFilter] = useState("");
  const [folderTitles, setFolderTitles] = useState<Record<string, string>>({ "": "My OneDrive" });
  const [search, setSearch] = useState("");
  const [link, setLink] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  // The newest PDFs the sign-in reaches, shown above the folders as Survey's
  // picker and Microsoft's own do. Asked once; a refusal hides the list only.
  const [recent, setRecent] = useState<DriveFile[] | null>(null);
  const listed = view.kind === "list";
  // A list asks again by itself; bringing in a file is the person's own press.
  useTryAgainWhenBack(view.kind === "error" && !view.reconnect && !view.pick && Boolean(view.again), () => { if (view.kind === "error") view.again?.(); });
  // A site's library has an address of its own: the site it was opened from is one step up.
  const [placeParent, setPlaceParent] = useState<Record<string, string>>({});
  const upFrom = (folder: string) => placeParent[folder] ?? parentFolder(folder);

  // Kept in refs so a parent re-render never reloads the listing.
  const onPickedRef = useRef(onPicked);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onPickedRef.current = onPicked;
    onCloseRef.current = onClose;
  });

  /** The list last on screen: a failure goes back to it, not to the top. */
  const [lastList, setLastList] = useState<{ request: { folder?: string; search?: string }; title: string } | null>(null);

  const pick = useCallback(async function pickFile(file: DriveFile) {
    setView({ kind: "busy", text: `Getting ${file.name}…` });
    const got = await openDrivePdf(createClient(), file);
    if (isDriveError(got)) {
      setView({ kind: "error", error: got.error, reconnect: got.code === "reconnect", again: got.error === TOO_LARGE_FILE ? undefined : () => void pickFile(file), pick: true });
      return;
    }
    onPickedRef.current(got);
    onCloseRef.current();
  }, []);

  const load = useCallback(async function open(request: { folder?: string; search?: string; folderLink?: string }, title: string) {
    setFilter("");
    setView({ kind: "busy", text: request.search ? "Searching…" : "Opening…" });
    // No kind: Survey's driveBrowse already lists PDFs and Visio drawings,
    // and its request check refuses any kind it doesn't know (#916).
    const res = await browseDrive(createClient(), request);
    if (isDriveError(res)) {
      setView({ kind: "error", error: res.error, reconnect: res.code === "reconnect" || res.code === "not_connected", again: request.folderLink ? undefined : () => void open(request, title) });
      return;
    }
    if (res.file) {
      await pick(res.file);
      return;
    }
    const folder = res.folder ?? request.folder ?? "";
    if (!folder) setScope((current) => current === "sites" ? "all" : current);
    if (folder) setFolderTitles((titles) => ({ ...titles, [folder]: res.name || titles[folder] || title }));
    setLastList({ request: request.search ? { folder: request.folder, search: request.search } : { folder }, title });
    setView({ kind: "list", listing: res, folder, title: res.name || title, search: request.search });
  }, [pick]);

  useEffect(() => {
    if (signInTab !== undefined) return;
    let live = true;
    void (async () => {
      const status = await microsoftStatus(createClient());
      if (!live) return;
      if (isDriveError(status)) {
        setView({ kind: "error", error: status.error, again: () => void load({ folder: "" }, "OneDrive") });
        return;
      }
      setEmail(status.email);
      if (!status.connected) setView({ kind: "connect" });
      else void load({ folder: "" }, "OneDrive");
    })();
    return () => {
      live = false;
    };
  }, [load, signInTab]);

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

  // The newest press of Connect; an older one, or a closed dialog, stops waiting.
  const attempt = useRef(0);
  const connect = useCallback(async (tab?: Window | null) => {
    const mine = (attempt.current += 1);
    setView({ kind: "connecting" });
    const result = await connectMicrosoft(createClient(), { tab, cancelled: () => attempt.current !== mine });
    if (attempt.current !== mine) return;
    if (!result.ok) {
      setView({ kind: "connect", error: result.error });
      return;
    }
    // The account's name stands in the heading from the first list on, so it never moves the list later.
    const status = await microsoftStatus(createClient());
    if (attempt.current !== mine) return;
    if (!isDriveError(status)) setEmail(status.email);
    void load({ folder: "" }, "OneDrive");
  }, [load]);
  useEffect(() => {
    let live = signInTab !== undefined;
    void Promise.resolve().then(() => {
      if (live) void connect(signInTab);
    });
    return () => {
      live = false;
      attempt.current += 1;
    };
  }, [connect, signInTab]);

  // A code typed here finished the sign-in, so stop waiting for the other tab.
  function codeDone() {
    attempt.current += 1;
    void microsoftStatus(createClient()).then((status) => { if (!isDriveError(status)) setEmail(status.email); });
    void load({ folder: "" }, "OneDrive");
  }

  const row = DRIVE_ROW;
  const head = "border-b px-[18px] pb-1.5 pt-3 text-[11px] font-semibold";
  const atSiteList = view.kind === "list" && view.folder === SHAREPOINT_SITES;
  const atTop = view.kind === "list" && !view.search && view.folder === "";
  const matches = (name: string) => name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
  const places = view.kind === "list" ? view.listing.places.filter((place) => matches(place.name) && (!atTop || placeInView(place, scope))) : [];
  const folders = view.kind === "list" && (!atTop || scope === "all" || scope === "mine") ? view.listing.folders.filter(matches) : [];
  const files = view.kind === "list" && (!atTop || scope === "all" || scope === "mine") ? view.listing.files.filter((file) => matches(file.name)) : [];
  const showRecent = atTop && scope === "all" && !filter && Boolean(recent?.length);
  const breadcrumbs: string[] = [];
  if (view.kind === "list" && !view.search) {
    for (let folder: string | null = view.folder; folder !== null; folder = upFrom(folder)) {
      breadcrumbs.unshift(folder);
      // A site is not in anyone's OneDrive, so its path starts at the sites.
      if (folder === SHAREPOINT_SITES) break;
    }
  }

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

  const asksToConnect = view.kind === "connect" || view.kind === "connecting";

  return createPortal(
    <DialogScrim
      onClose={onClose}
      className="z-[1000]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* One height while it shows folders, so nothing jumps between one and the
          next. The connect step is a short question, as in Survey. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Open a plan from OneDrive or SharePoint"
        className={`${DIALOG_CARD} flex flex-col ${asksToConnect ? "max-w-[420px]" : "h-[min(80vh,640px)] max-w-[520px]"}`}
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
          <p className="my-auto px-[18px] py-10 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
            {view.kind === "busy" ? view.text : "Checking your Microsoft sign-in…"}
          </p>
        ) : null}

        {view.kind === "connecting" || view.kind === "connect" ? (
          <MicrosoftConnectStep
            why={`Connect Microsoft once to your ${SUITE_ACCOUNT_NAME}, and Walkthru can open your files.`}
            label={connectLabel}
            waiting={view.kind === "connecting"}
            error={view.kind === "connect" ? view.error : undefined}
            onConnect={() => void connect()}
            onDone={codeDone}
          />
        ) : null}

        {view.kind === "error" ? (
          <div className="my-auto min-h-0 overflow-y-auto px-[18px] py-8 text-center">
            <p role="alert" className="text-[13px]">
              {view.error}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {view.reconnect || view.again ? (
                <button type="button" onClick={() => (view.reconnect ? void connect() : view.again?.())} className={buttonClass("primary", "md")}>
                  {view.reconnect ? "Connect Microsoft again" : "Try again"}
                </button>
              ) : null}
              {/* Also when Microsoft must be connected again: the rest of OneDrive may still open (KAL-1048). */}
              {(view.reconnect || view.again) && !lastList ? null : (
                <button type="button" onClick={() => void load(lastList?.request ?? { folder: "" }, lastList?.title ?? "OneDrive")} className={buttonClass("ghost", "md")}>
                  Back to files
                </button>
              )}
            </div>
            {view.reconnect ? <MicrosoftCodeBox onDone={codeDone} /> : null}
          </div>
        ) : null}

        {view.kind === "list" ? (
          <>
            <form
              className="mb-2.5 flex gap-[5px] border-b border-[var(--rule)] px-[18px] pb-3"
              onSubmit={(e) => {
                e.preventDefault();
                const text = search.trim();
                if (atSiteList) void load({ folder: SHAREPOINT_SITES, search: text }, "SharePoint Sites");
                else if (text) void load({ search: text }, `Search: ${text}`);
              }}
            >
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={atSiteList ? "Search SharePoint sites" : "Search plans in OneDrive, SharePoint and Teams"}
                aria-label={atSiteList ? "Search SharePoint sites" : "Search PDFs"}
                className={`${DIALOG_INPUT} flex-1`}
              />
              <button type="submit" className={buttonClass("ghost", "md")}>
                Search
              </button>
            </form>
            {atTop || atSiteList ? <DriveViews view={atSiteList ? "sites" : scope} onChange={(next) => {
              setScope(next);
              setFilter("");
              setSearch("");
              if (next === "sites") void load({ folder: SHAREPOINT_SITES }, "SharePoint Sites");
              else if (atSiteList) void load({ folder: "" }, "OneDrive");
            }} /> : null}
            {!view.search ? (
              // The inset sits on a wrapper: a full-width input with side
              // margins runs past the dialog's edge (#919).
              <div className="px-[18px] pb-2" data-testid="drive-filter-row">
                <input value={filter} onChange={(event) => setFilter(event.target.value)}
                  aria-label="Filter this location" placeholder="Filter this location"
                  className={DIALOG_INPUT} />
              </div>
            ) : null}
            {showRecent ? null : (
              <div className="flex min-h-9 items-center gap-2 px-[18px] py-1.5 text-[12px]" style={{ color: "var(--ink-muted)" }}>
                {view.search || upFrom(view.folder) !== null ? (
                  <button
                    type="button"
                    onClick={() => void load({ folder: view.search ? "" : (upFrom(view.folder) ?? "") }, "OneDrive")}
                    className={buttonClass("ghost", "xs")}
                  >
                    Back
                  </button>
                ) : null}
                {view.search ? <span className="truncate">{view.title}</span> : (
                  <nav aria-label="Folder path" className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap">
                    {breadcrumbs.map((folder) => {
                      const label = folder ? folderTitles[folder] ?? folder.split("/").at(-1) : scope === "shared" ? "Shared with me" : folderTitles[""];
                      return folder === view.folder ? <span key={folder} aria-current="location">{label}</span> : (
                        <button type="button" key={folder} className="underline" onClick={() => void load({ folder }, label ?? "Folder")}>
                          {label} <span aria-hidden="true">›</span>
                        </button>
                      );
                    })}
                  </nav>
                )}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto border-t" style={{ borderColor: "var(--rule)" }}>
              {showRecent ? (
                <>
                  <p className={head} style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}>
                    Recent
                  </p>
                  {recent?.map((f) => fileRow(f, "recent-"))}
                  <p className={head} style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}>
                    {view.title}
                  </p>
                </>
              ) : null}
              {places.map((p) => (
                <button key={p.folder} type="button" className={row} style={{ borderColor: "var(--rule)" }} onClick={() => {
                  if (isSharePointDirectory(view.folder)) setPlaceParent((from) => ({ ...from, [p.folder]: view.folder }));
                  void load({ folder: p.folder }, p.name);
                }}>
                  <LinkIcon />
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
              {folders.map((name) => (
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
              {files.map((f) => fileRow(f))}
              {view.listing.more && !filter ? (
                <p className="px-[18px] py-3 text-[12px]" style={{ color: "var(--ink-muted)" }}>
                  This folder has more files than Walkthru can list. Find yours by name with Search above.
                </p>
              ) : null}
              {!places.length && !folders.length && !files.length && !showRecent ? (
                <div className="px-[18px] py-8 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
                  {scope === "sites" && atTop && !filter ? "Paste a SharePoint or Teams link to browse its files." : filter ? "No matches in this location." : view.search ? "No plans match your search." : "No folders or PDFs here."}
                  <ClearSearch query={filter || (view.search ?? "")} onClear={() => {
                    if (filter) setFilter("");
                    else {
                      setSearch("");
                      void load({ folder: atSiteList ? SHAREPOINT_SITES : "" }, atSiteList ? "SharePoint Sites" : "OneDrive");
                    }
                  }} center />
                </div>
              ) : null}
            </div>

          </>
        ) : null}
        {listed || (view.kind === "error" && !view.reconnect) ? (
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
        ) : null}
      </div>
    </DialogScrim>,
    document.body,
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
