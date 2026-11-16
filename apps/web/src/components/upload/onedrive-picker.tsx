"use client";

import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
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

// The home page's palette. The picker renders on document.body, outside the
// home wrapper that sets these, so it sets them itself.
const PALETTE = {
  "--paper": "#1c1c1e",
  "--paper-deep": "#131315",
  "--ink": "#e8e7e2",
  "--ink-muted": "#8c8c8a",
  "--ink-quiet": "#5c5c5a",
  "--rule": "#2c2c2f",
  "--rule-strong": "#3f3f43",
  "--accent": "#e07a5e",
} as CSSProperties;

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

  const row = "flex w-full items-center gap-3 border-b px-4 py-2.5 text-left text-[13px] hover:bg-[var(--paper-deep)]";

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 px-4"
      style={PALETTE}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Open a plan from OneDrive or SharePoint"
        className="flex max-h-[80vh] w-full max-w-[520px] flex-col overflow-hidden rounded-[2px] border"
        style={{ background: "var(--paper)", borderColor: "var(--rule)", color: "var(--ink)" }}
      >
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--rule)" }}>
          <div className="min-w-0">
            <p className="text-[15px] font-medium">Open from OneDrive or SharePoint</p>
            {email ? (
              <p className="truncate text-[12px]" style={{ color: "var(--ink-muted)" }}>
                {email}
              </p>
            ) : null}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="px-1 text-[20px] leading-none" style={{ color: "var(--ink-quiet)" }}>
            ×
          </button>
        </div>

        {view.kind === "checking" || view.kind === "busy" ? (
          <p className="px-4 py-10 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
            {view.kind === "busy" ? view.text : "Checking your Microsoft sign-in…"}
          </p>
        ) : null}

        {view.kind === "connecting" ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
              Say yes on the Microsoft page in the new tab. Walkthru finishes on its own.
            </p>
            <MicrosoftCodeBox onDone={codeDone} />
          </div>
        ) : null}

        {view.kind === "connect" ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[13px]" style={{ color: "var(--ink-muted)" }}>
              Connect Microsoft once to your {SUITE_ACCOUNT_NAME}, and Walkthru can open your files.
            </p>
            {view.error ? (
              <p role="alert" className="mt-3 text-[12px]" style={{ color: "var(--accent)" }}>
                {view.error}
              </p>
            ) : null}
            <button
              type="button"
              onClick={connect}
              className="mt-4 rounded-[2px] px-4 py-2 text-[13px] font-medium"
              style={{ background: "var(--ink)", color: "var(--paper)" }}
            >
              Connect Microsoft
            </button>
            <MicrosoftCodeBox onDone={codeDone} />
          </div>
        ) : null}

        {view.kind === "error" ? (
          <div className="px-4 py-8 text-center">
            <p role="alert" className="text-[13px]">
              {view.error}
            </p>
            <button
              type="button"
              onClick={() => (view.reconnect ? void connect() : void load({ folder: "" }, "OneDrive"))}
              className="mt-4 rounded-[2px] px-4 py-2 text-[13px] font-medium"
              style={{ background: "var(--ink)", color: "var(--paper)" }}
            >
              {view.reconnect ? "Connect Microsoft again" : "Try again"}
            </button>
            {view.reconnect ? <MicrosoftCodeBox onDone={codeDone} /> : null}
          </div>
        ) : null}

        {view.kind === "list" ? (
          <>
            <form
              className="flex gap-2 border-b px-4 py-2.5"
              style={{ borderColor: "var(--rule)" }}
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
                className="min-w-0 flex-1 rounded-[2px] border px-2 py-1.5 text-[13px]"
                style={{ borderColor: "var(--rule-strong)", background: "var(--paper-deep)", color: "var(--ink)" }}
              />
              <button type="submit" className="rounded-[2px] border px-3 text-[12px]" style={{ borderColor: "var(--rule-strong)" }}>
                Search
              </button>
            </form>
            <div className="flex items-center gap-2 px-4 py-2 text-[12px]" style={{ color: "var(--ink-muted)" }}>
              {view.search || parentFolder(view.folder) !== null ? (
                <button
                  type="button"
                  onClick={() => void load({ folder: view.search ? "" : (parentFolder(view.folder) ?? "") }, "OneDrive")}
                  className="underline"
                >
                  ← Back
                </button>
              ) : null}
              <span className="truncate">{view.title}</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto border-t" style={{ borderColor: "var(--rule)" }}>
              {view.listing.places.map((p) => (
                <button key={p.folder} type="button" className={row} style={{ borderColor: "var(--rule)" }} onClick={() => void load({ folder: p.folder }, p.name)}>
                  <span aria-hidden>🔗</span>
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
                  <span aria-hidden>📁</span>
                  <span className="truncate">{name}</span>
                </button>
              ))}
              {view.listing.files.map((f) => (
                <button key={f.itemId} type="button" className={row} style={{ borderColor: "var(--rule)" }} onClick={() => void pick(f)}>
                  <span aria-hidden>📄</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{f.name}</span>
                    {f.where ? (
                      <span className="block truncate text-[11px]" style={{ color: "var(--ink-quiet)" }}>
                        {f.where}
                      </span>
                    ) : null}
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: "var(--ink-quiet)" }}>
                    {formatDriveSize(f.size)}
                  </span>
                </button>
              ))}
              {!view.listing.places.length && !view.listing.folders.length && !view.listing.files.length ? (
                <p className="px-4 py-8 text-center text-[13px]" style={{ color: "var(--ink-muted)" }}>
                  No folders or PDFs here.
                </p>
              ) : null}
            </div>
            <form
              className="flex gap-2 border-t px-4 py-2.5"
              style={{ borderColor: "var(--rule)" }}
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
                className="min-w-0 flex-1 rounded-[2px] border px-2 py-1.5 text-[13px]"
                style={{ borderColor: "var(--rule-strong)", background: "var(--paper-deep)", color: "var(--ink)" }}
              />
              <button type="submit" className="rounded-[2px] border px-3 text-[12px]" style={{ borderColor: "var(--rule-strong)" }}>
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
