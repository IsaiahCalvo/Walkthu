"use client";

// The no-account page (KAL-666): pick a PDF, or reopen one kept in this
// browser, and mark it up in the real viewer. `?file=<id>` names the open
// file, so a refresh comes back to it. Once signed in, the same page moves
// the files into the account (KAL-673); `?file=` moves that one at once.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import { OpeningNameProvider, WalkthroughLoading } from "@/components/tab-shell/walkthrough-loading";
import { looksLikePdf } from "@/lib/device-cache/pdf-byte-cache";
import { ACCOUNT_NEEDED_EVENT } from "@/lib/device-walkthrough/account-needed";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import {
  deviceWalkthroughDetails,
  newDeviceWalkthrough,
  type DeviceWalkthrough,
} from "@/lib/device-walkthrough/model";
import { moveToAccount } from "@/lib/device-walkthrough/move-to-account-client";
import { markDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import {
  DEVICE_WALKTHROUGH_MAX_BYTES,
  addDeviceWalkthrough,
  listDeviceWalkthroughs,
  readDeviceWalkthrough,
  readDeviceWalkthroughBytes,
  removeDeviceWalkthrough,
  updateDeviceWalkthrough,
} from "@/lib/device-walkthrough/store";
import { inNativeShell } from "@/lib/native-shell-session";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { DevicePhoneHome } from "./device-phone-home";
import { SignInLink } from "./sign-in-link";
import { useHomePhone } from "@/components/upload/home/home-pointer";
import { RenameWalkthroughDialog } from "@/components/upload/home/rename-walkthrough-dialog";
import { PhoneWalkFrameProvider } from "@/components/viewer/phone-walk-frame";
import { TOAST, TOAST_SPOT } from "@/components/toast-look";
import {
  PAGE_CARD,
  PAGE_COUNT,
  PAGE_TITLE,
  PICK_ON,
  buttonClass,
} from "@/components/upload/home/home-control-classes";

const Viewer = dynamic(
  () => import("@/components/viewer/walkthrough-viewer").then((mod) => mod.WalkthroughViewer),
  { loading: () => <WalkthroughLoading /> },
);

type Open =
  | { status: "none" }
  | { status: "loading"; id: string }
  | { status: "ready"; id: string; details: WalkthroughDetails; url: string }
  | { status: "missing"; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fileIdFromLocation(): string | null {
  const id = new URLSearchParams(window.location.search).get("file");
  return id && UUID.test(id) ? id.toLowerCase() : null;
}

function showFileInAddress(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("file", id);
  else url.searchParams.delete("file");
  window.history.pushState(null, "", url);
}

function sizeText(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function dateText(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

type Moving = { id: string; percent: number | null };

export function DeviceTry({ signedIn = false }: { signedIn?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>({ status: "none" });
  const [files, setFiles] = useState<DeviceWalkthrough[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropping, setDropping] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [moveError, setMoveError] = useState<{ id: string; reason: string } | null>(null);
  const movingRef = useRef(false);

  // A tool that needs an account says so here, with a way to sign in.
  useEffect(() => {
    let timer = 0;
    const show = (event: Event) => {
      const message = (event as CustomEvent<{ message?: unknown }>).detail?.message;
      if (typeof message !== "string") return;
      window.clearTimeout(timer);
      setNotice(message);
      timer = window.setTimeout(() => setNotice(null), 6_000);
    };
    window.addEventListener(ACCOUNT_NEEDED_EVENT, show);
    return () => {
      window.removeEventListener(ACCOUNT_NEEDED_EVENT, show);
      window.clearTimeout(timer);
    };
  }, []);

  const releaseUrl = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  const refreshFiles = useCallback(async () => {
    setFiles(await listDeviceWalkthroughs());
  }, []);

  const moveFile = useCallback(
    async (id: string) => {
      if (movingRef.current) return;
      movingRef.current = true;
      setMoveError(null);
      setMoving({ id, percent: 0 });
      const result = await moveToAccount(id, (fraction) =>
        setMoving({ id, percent: fraction < 1 ? Math.round(fraction * 100) : null }),
      );
      if (result.ok) {
        router.push(`/walkthroughs/${result.walkthroughId}`);
        return;
      }
      movingRef.current = false;
      setMoving(null);
      setMoveError({ id, reason: result.reason });
      void refreshFiles();
    },
    [refreshFiles, router],
  );

  const openFile = useCallback(
    async (id: string | null) => {
      releaseUrl();
      if (signedIn) {
        // Someone signed in keeps the file in the account, not here.
        setOpen({ status: "none" });
        await refreshFiles();
        if (id) {
          showFileInAddress(null);
          void moveFile(id);
        }
        return;
      }
      if (!id) {
        setOpen({ status: "none" });
        void refreshFiles();
        return;
      }
      setOpen({ status: "loading", id });
      const [file, bytes] = await Promise.all([readDeviceWalkthrough(id), readDeviceWalkthroughBytes(id)]);
      if (!file || !bytes) {
        setOpen({ status: "missing", id });
        void refreshFiles();
        return;
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      urlRef.current = url;
      markDeviceWalkthrough(file.id);
      setOpen({ status: "ready", id, details: deviceWalkthroughDetails(file, url), url });
    },
    [moveFile, refreshFiles, releaseUrl, signedIn],
  );

  // Signed in with nothing left on this device: the account is home.
  useEffect(() => {
    if (signedIn && files && files.length === 0 && !moving && !moveError) router.replace("/");
  }, [files, moveError, moving, router, signedIn]);

  // The file shown now (open or still loading), for the address check below.
  const shownIdRef = useRef<string | null>(null);
  const shownId = open.status === "ready" || open.status === "loading" ? open.id : null;
  useEffect(() => {
    shownIdRef.current = shownId;
  }, [shownId]);

  useEffect(() => {
    const fromAddress = () => void openFile(fileIdFromLocation());
    fromAddress();
    // A sheet or menu that closes takes its own history entry off with a
    // quiet back (lib/back-layer.ts). In Chromium this listener, added
    // first, still hears that popstate, and reopening the same file rebuilt
    // the whole viewer on every close: a blank frame and a 140ms stall.
    // Only a back that lands on another file (or on the list) opens it.
    const onPopState = () => {
      const id = fileIdFromLocation();
      if (id !== null && id === shownIdRef.current) return;
      fromAddress();
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      releaseUrl();
    };
  }, [openFile, releaseUrl]);

  const addFile = useCallback(
    async (picked: File | null | undefined) => {
      if (!picked || busy) return;
      setError(null);
      if (picked.size > DEVICE_WALKTHROUGH_MAX_BYTES) {
        setError(`That file is too big to keep in the browser. The most is ${sizeText(DEVICE_WALKTHROUGH_MAX_BYTES)}.`);
        return;
      }
      setBusy(true);
      try {
        const bytes = await picked.arrayBuffer();
        if (!looksLikePdf(new Uint8Array(bytes))) {
          setError("That file is not a PDF. Pick a PDF to open.");
          return;
        }
        const file = newDeviceWalkthrough({
          id: crypto.randomUUID(),
          floorId: crypto.randomUUID(),
          assetId: crypto.randomUUID(),
          filename: picked.name || "Untitled.pdf",
          size: bytes.byteLength,
        });
        if (!(await addDeviceWalkthrough(file, bytes))) {
          setError("This browser would not keep the file. Free some space, or leave private browsing, and try again.");
          return;
        }
        showFileInAddress(file.id);
        await openFile(file.id);
      } catch {
        setError("That file could not be read. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [busy, openFile],
  );

  // Copy page adds marks the open viewer has not seen. Hand it the newest
  // record in place, as the signed-in app does, so its panels stay open.
  const openId = open.status === "ready" ? open.id : null;
  useEffect(() => {
    if (!openId) return;
    return addWalkthroughEventListener("walkthrough.content.reload", (event) => {
      if (event.detail?.walkthroughId !== openId) return;
      void readDeviceWalkthrough(openId).then((file) => {
        if (!file) return;
        setOpen((current) =>
          current.status === "ready" && current.id === openId
            ? { ...current, details: deviceWalkthroughDetails(file, current.url) }
            : current,
        );
      });
    });
  }, [openId]);

  const closeFile = useCallback(() => {
    showFileInAddress(null);
    void openFile(null);
  }, [openFile]);

  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const deleteFile = useCallback(
    async (file: DeviceWalkthrough) => {
      const ok = await confirm({
        title: `Delete "${file.name}"?`,
        message: "It is removed from this device. This can't be undone.",
        confirmLabel: "Delete",
        danger: true,
      });
      if (!ok) return;
      await removeDeviceWalkthrough(file.id);
      void refreshFiles();
    },
    [confirm, refreshFiles],
  );

  // A phone has no bar over the viewer: Back stands in its header and Rename
  // in its More menu, as Survey's (phone-walk-frame.tsx).
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const phoneFrame = useMemo(
    () => ({
      user: null,
      onBack: closeFile,
      onRename: (id: string, name: string) => setRenaming({ id, name }),
    }),
    [closeFile],
  );
  const saveName = useCallback(async (id: string, name: string) => {
    const saved = await updateDeviceWalkthrough(id, (file) => ({ file: { ...file, name }, result: true }));
    if (!saved) return "Couldn’t save the name. Try again.";
    setOpen((current) =>
      current.status === "ready" && current.id === id
        ? { ...current, details: { ...current.details, name } }
        : current,
    );
    void refreshFiles();
    return null;
  }, [refreshFiles]);
  const renameDialog = renaming ? (
    <RenameWalkthroughDialog
      initialName={renaming.name}
      onSave={(name) => saveName(renaming.id, name)}
      onClose={() => setRenaming(null)}
    />
  ) : null;
  const phone = useHomePhone();

  if (open.status === "loading") {
    return (
      <PhoneWalkFrameProvider value={phoneFrame}>
        <WalkthroughLoading name={files?.find((file) => file.id === fileIdFromLocation())?.name} />
      </PhoneWalkFrameProvider>
    );
  }

  if (open.status === "ready") {
    return (
      <PhoneWalkFrameProvider value={phoneFrame}>
      <div className="viewer-editorial viewer-surfaces flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]" data-testid="device-viewer">
        <div className="flex phone:hidden h-10 shrink-0 items-center gap-3 border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-3 text-[13px] text-[var(--text-secondary)] max-sm:h-12 max-sm:gap-2 max-sm:px-2 pointer-coarse:h-12">
          <button
            type="button"
            onClick={closeFile}
            className="flex h-7 shrink-0 items-center justify-center rounded-md px-2 font-medium text-[var(--text-primary)] max-sm:h-11 max-sm:min-w-[44px] pointer-coarse:h-11 pointer-coarse:min-w-[44px]"
          >
            Files
          </button>
          <span className="min-w-0 flex-1 truncate text-[var(--text-muted)]">
            <span className="sm:hidden">On this device only.</span>
            <span className="hidden sm:inline">Kept on this device only. Sign in to keep it in your account.</span>
          </span>
          <SignInLink className="flex h-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] px-3 font-semibold transition-shadow hover:shadow-[inset_0_0_0_999px_var(--state-fill-hover)] active:shadow-[inset_0_0_0_999px_var(--state-fill-press)] relative max-sm:h-8 pointer-coarse:h-8 pointer-coarse:min-w-[44px] max-sm:after:absolute max-sm:after:-inset-y-1.5 max-sm:after:inset-x-0 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:inset-x-0" />
        </div>
        <div className="min-h-0 flex-1">
          <DynamicLoadErrorBoundary
            title="Couldn’t open the file"
            message="The viewer failed to load. Try it again."
            logTag="[device:viewer-load-failed]"
          >
            <OpeningNameProvider value={open.details.name}>
              <Viewer key={open.id} initialData={open.details} mode="edit" />
            </OpeningNameProvider>
          </DynamicLoadErrorBoundary>
        </div>
        {notice ? (
          // Walkthru's one toast spot and look: pinned at left 50% it got half
          // a phone's width, wrapped a word a line and covered the tool bar.
          <div className={TOAST_SPOT}>
            <div role="status" data-testid="account-needed" className={TOAST}>
              <span>{notice}</span>
              <SignInLink className="shrink-0 rounded font-semibold text-[var(--accent)] hover:underline active:text-[var(--accent-pressed)]" />
            </div>
          </div>
        ) : null}
        {renameDialog}
      </div>
      </PhoneWalkFrameProvider>
    );
  }

  // The phone app: Survey's phone Home for a visitor.
  if (phone && !signedIn) {
    return (
      <>
        <DevicePhoneHome
          files={files}
          busy={busy}
          error={error}
          missing={open.status === "missing"}
          onOpen={(id) => {
            showFileInAddress(id);
            void openFile(id);
          }}
          onAddFile={addFile}
          onRename={(id, name) => setRenaming({ id, name })}
          onDelete={async (ids) => {
            await Promise.all(ids.map((id) => removeDeviceWalkthrough(id)));
            await refreshFiles();
          }}
        />
        {renameDialog}
      </>
    );
  }

  const fileCount = files?.length ?? 0;
  const openButton = signedIn ? null : (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={() => inputRef.current?.click()}
      className={buttonClass("primary")}
    >
      <UploadIcon />
      {busy ? "Opening…" : "Open a PDF"}
    </button>
  );

  // Survey's Documents page with no account (KAL-789): the side menu, a page
  // head with the coral button last, and one list card that takes a drop.
  return (
    <main className="viewer-editorial flex h-full min-h-0 bg-[var(--paper-deep)] text-[var(--ink)] max-sm:flex-col">
      {confirmDialog}
      <nav
        aria-label="Walkthru"
        data-testid="try-rail"
        className="flex w-[168px] shrink-0 flex-col gap-0.5 border-r border-[var(--rule)] px-2.5 py-4 max-sm:w-full max-sm:flex-row max-sm:items-center max-sm:border-b max-sm:border-r-0 max-sm:px-2 max-sm:py-1.5"
      >
        <Link
          href="/"
          aria-label="Walkthru home"
          className="mb-4 inline-flex self-start rounded-[6px] text-[var(--ink)] max-sm:mb-0 max-sm:self-center"
        >
          <WalkthroughLogo size={21} />
        </Link>
        <span
          aria-current="page"
          className={`flex h-[29px] items-center gap-2 rounded-[6px] px-2 text-[12px] max-sm:ml-2 ${PICK_ON}`}
        >
          <span className="min-w-0 flex-1 truncate">On this device</span>
          <span className="tabular-nums text-[var(--ink-muted)]">{fileCount}</span>
        </span>
        <div className="mt-auto border-t border-[var(--rule)] pt-2 max-sm:ml-auto max-sm:mt-0 max-sm:border-t-0 max-sm:pt-0">
          {signedIn ? (
            <Link href="/" className={`${buttonClass("ghost", "md")} w-full`}>
              My walkthroughs
            </Link>
          ) : (
            <SignInLink className={`${buttonClass("accent-outline", "md")} w-full`} />
          )}
        </div>
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <header data-testid="try-head" className="flex shrink-0 items-start justify-between gap-4 px-[18px] pb-3 pt-4 max-sm:flex-wrap max-sm:px-3">
          <div className="min-w-0">
            <h1 className={PAGE_TITLE}>
              {signedIn ? "Move your PDFs into your account" : "Mark up a PDF"}
            </h1>
            <p className={`mt-2 ${PAGE_COUNT}`}>
              {signedIn
                ? `These PDFs are only ${inNativeShell() ? "on this phone" : "in this browser"}. Move one into your account to keep it, with its marks and pages.`
                : `${fileCount} ${fileCount === 1 ? "file" : "files"} · no account needed. Files stay in this browser.`}
            </p>
          </div>
          {/* With no files yet the card below holds the one button (#733). */}
          {files && files.length > 0 ? openButton : null}
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            data-testid="device-file-input"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = "";
              void addFile(picked);
            }}
          />
        </header>

        <section
          data-testid={signedIn ? "device-move" : "device-open"}
          data-state={dropping ? "over" : "idle"}
          onDragOver={(event) => {
            if (signedIn) return;
            event.preventDefault();
            setDropping(true);
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(event) => {
            if (signedIn) return;
            event.preventDefault();
            setDropping(false);
            void addFile(event.dataTransfer.files?.[0]);
          }}
          data-files={files ? (files.length ? "some" : "none") : "loading"}
          className={`mx-2 mb-2 flex min-h-[320px] flex-1 flex-col overflow-hidden ${PAGE_CARD} ${
            dropping ? "bg-[var(--accent-bg)] outline outline-2 outline-[var(--accent)]" : ""
          }`}
        >
          {error ? (
            <p role="alert" className="border-b border-[var(--rule)] px-[18px] py-2.5 text-[12px] text-[var(--danger-text)]">
              {error}
            </p>
          ) : null}
          {open.status === "missing" ? (
            <p role="status" className="border-b border-[var(--rule)] px-[18px] py-2.5 text-[12px] text-[var(--ink-muted)]">
              That file is no longer on this device.
            </p>
          ) : null}
          {moveError && !files?.some((file) => file.id === moveError.id) ? (
            <p role="alert" className="border-b border-[var(--rule)] px-[18px] py-2.5 text-[12px] text-[var(--danger-text)]">
              {moveError.reason}
            </p>
          ) : null}

          {files && files.length > 0 ? (
            <ul>
              {files.map((file) => (
                <li key={file.id} data-testid="device-file-row" className="border-b border-[var(--rule)]">
                  <div className="flex min-h-[52px] items-center gap-2 pr-3">
                    {signedIn ? (
                      <div className="flex min-w-0 flex-1 items-center gap-3 px-[18px] py-2">
                        <FileName file={file} />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          showFileInAddress(file.id);
                          void openFile(file.id);
                        }}
                        className="flex min-h-[52px] min-w-0 flex-1 cursor-pointer items-center gap-3 px-[18px] py-2 text-left"
                      >
                        <FileName file={file} />
                      </button>
                    )}
                    {signedIn ? (
                      <button
                        type="button"
                        disabled={moving !== null}
                        aria-busy={moving?.id === file.id}
                        onClick={() => void moveFile(file.id)}
                        className={buttonClass("primary")}
                      >
                        {moving?.id === file.id
                          ? moving.percent === null
                            ? "Saving…"
                            : `Moving… ${moving.percent}%`
                          : "Move to my account"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={moving?.id === file.id}
                      onClick={() => void deleteFile(file)}
                      className={buttonClass("danger-outline")}
                    >
                      Delete
                    </button>
                  </div>
                  {moveError?.id === file.id ? (
                    <p role="alert" className="px-[18px] pb-3 text-[12px] text-[var(--danger-text)]">
                      {moveError.reason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {files && files.length === 0 && !signedIn ? (
            <div className="m-auto flex flex-col items-center px-6 py-16 text-center">
              <span
                aria-hidden="true"
                className="inline-flex h-11 w-11 items-center justify-center rounded-[8px] bg-[var(--bg-elev-2)] text-[var(--ink-soft)]"
              >
                <UploadIcon size={16} />
              </span>
              <p className="mt-3 text-[13px] font-semibold text-[var(--ink)]">No PDFs yet</p>
              <p className="mt-1 max-w-[46ch] text-[12px] leading-[1.5] text-[var(--ink-muted)]">
                Open a PDF, or drag one here, to mark it up. It stays in this browser.
              </p>
              <div className="mt-4">{openButton}</div>
            </div>
          ) : null}

          {files && files.length > 0 ? (
            <p className="mt-auto px-[18px] py-3 text-[12px] text-[var(--ink-muted)]">
              {signedIn
                ? `${inNativeShell() ? "Removing the app" : "Clearing this browser's data"} removes them. A file moved into your account is kept there.`
                : "These files are only in this browser. Clearing its data removes them."}
            </p>
          ) : null}
        </section>

        {signedIn ? null : (
          <p className="px-[18px] pb-4 pt-1 text-[12px] leading-[1.5] text-[var(--ink-muted)] max-sm:px-3">
            A walkthrough with nodes, photos, recording and sharing needs an account.{" "}
            <SignInLink
              view="create"
              className="cursor-pointer font-semibold text-[var(--ink)] underline underline-offset-2 hover:text-[var(--accent)]"
            >
              Create one
            </SignInLink>
          </p>
        )}
      </div>
    </main>
  );
}

function FileName({ file }: { file: DeviceWalkthrough }) {
  return (
    <>
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--ink)]">
        {file.name}
      </span>
      <span className="hidden shrink-0 text-[12px] tabular-nums text-[var(--ink-muted)] sm:inline">
        {dateText(file.updatedAt)} · {sizeText(file.size)}
      </span>
    </>
  );
}

function UploadIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 10.5V2.5M5 5.5l3-3 3 3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" />
    </svg>
  );
}
