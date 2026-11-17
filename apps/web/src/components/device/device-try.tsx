"use client";

// The no-account page (KAL-666): pick a PDF, or reopen one kept in this
// browser, and mark it up in the real viewer. `?file=<id>` names the open
// file, so a refresh comes back to it. Once signed in, the same page moves
// the files into the account (KAL-673); `?file=` moves that one at once.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import { WalkthroughLoading } from "@/components/tab-shell/walkthrough-loading";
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
} from "@/lib/device-walkthrough/store";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { SignInLink } from "./sign-in-link";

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

  useEffect(() => {
    const fromAddress = () => void openFile(fileIdFromLocation());
    fromAddress();
    window.addEventListener("popstate", fromAddress);
    return () => {
      window.removeEventListener("popstate", fromAddress);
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

  const deleteFile = useCallback(
    async (file: DeviceWalkthrough) => {
      if (!window.confirm(`Delete "${file.name}" from this device? This can't be undone.`)) return;
      await removeDeviceWalkthrough(file.id);
      void refreshFiles();
    },
    [refreshFiles],
  );

  if (open.status === "loading") return <WalkthroughLoading />;

  if (open.status === "ready") {
    return (
      <div className="viewer-editorial viewer-surfaces flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]" data-testid="device-viewer">
        <div className="flex h-10 shrink-0 items-center gap-3 border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-3 text-[13px] text-[var(--text-secondary)]">
          <button
            type="button"
            onClick={closeFile}
            className="flex h-7 shrink-0 items-center rounded-md px-2 font-medium text-[var(--text-primary)]"
          >
            Files
          </button>
          <span className="min-w-0 flex-1 truncate text-[var(--text-muted)]">
            <span className="sm:hidden">On this device only.</span>
            <span className="hidden sm:inline">Kept on this device only. Sign in to keep it in your account.</span>
          </span>
          <SignInLink className="flex h-7 shrink-0 items-center rounded-md bg-[var(--accent)] px-3 font-semibold transition-shadow hover:shadow-[inset_0_0_0_999px_var(--state-fill-hover)] active:shadow-[inset_0_0_0_999px_var(--state-fill-press)]" />
        </div>
        <div className="min-h-0 flex-1">
          <DynamicLoadErrorBoundary
            title="Couldn’t open the file"
            message="The viewer failed to load. Try it again."
            logTag="[device:viewer-load-failed]"
          >
            <Viewer key={open.id} initialData={open.details} mode="edit" />
          </DynamicLoadErrorBoundary>
        </div>
        {notice ? (
          <div
            role="status"
            data-testid="account-needed"
            className="pointer-events-auto fixed bottom-6 left-1/2 z-[200] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-4 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-4 py-2.5 text-[13px] text-[var(--text-primary)] shadow-[0_12px_30px_rgba(0,0,0,0.55)]"
          >
            <span>{notice}</span>
            <SignInLink className="shrink-0 rounded font-semibold text-[var(--accent)] hover:underline active:text-[var(--accent-pressed)]" />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <main className="viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas-deep)] text-[var(--text-primary)]">
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-5 px-5 py-8 sm:py-12">
        <header className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="Walkthru home" className="-m-1 rounded-md p-1 transition-colors hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)] active:transition-none">
            <WalkthroughLogo size={24} />
          </Link>
          {signedIn ? (
            <Link
              href="/"
              className="flex h-9 items-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)] active:bg-[var(--bg-canvas-deep)]"
            >
              My walkthroughs
            </Link>
          ) : (
            <SignInLink className="flex h-9 items-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)] active:bg-[var(--bg-canvas-deep)]" />
          )}
        </header>

        {signedIn ? null : (
        <section
          data-testid="device-open"
          onDragOver={(event) => {
            event.preventDefault();
            setDropping(true);
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDropping(false);
            void addFile(event.dataTransfer.files?.[0]);
          }}
          className={`rounded-lg border bg-[var(--bg-elev-1)] p-6 transition-colors sm:p-8 ${
            dropping
              ? "border-[var(--accent)] bg-[var(--accent-bg)] outline outline-2 outline-[var(--accent)]"
              : "border-[var(--border-1)]"
          }`}
        >
          <h1 className="text-2xl font-semibold tracking-normal sm:text-3xl">Mark up a PDF. No account needed.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-muted)]">
            Open a PDF, draw on it, move, turn or delete pages, and export it. The file stays in this
            browser. It is not sent anywhere.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="flex h-10 items-center justify-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold disabled:cursor-progress disabled:opacity-60"
            >
              {busy ? "Opening…" : "Open a PDF"}
            </button>
            <span className="text-[13px] text-[var(--text-muted)]">or drop one here</span>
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
          </div>
          {error ? (
            <p role="alert" className="mt-4 text-[13px] text-[var(--destructive)]">
              {error}
            </p>
          ) : null}
          {open.status === "missing" ? (
            <p role="status" className="mt-4 text-[13px] text-[var(--text-muted)]">
              That file is no longer on this device.
            </p>
          ) : null}
        </section>
        )}

        {signedIn ? (
          <section data-testid="device-move">
            <h1 className="text-2xl font-semibold tracking-normal sm:text-3xl">Move your PDFs into your account</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-muted)]">
              These PDFs are only in this browser. Move one into your account to keep it, with its marks
              and pages, and to use every tool on it.
            </p>
            {open.status === "missing" ? (
              <p role="status" className="mt-4 text-[13px] text-[var(--text-muted)]">
                That file is no longer on this device.
              </p>
            ) : null}
          </section>
        ) : null}

        {files && files.length > 0 ? (
          <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)]">
            <h2 className="px-5 pt-4 text-[13px] font-semibold">On this device</h2>
            <p className="px-5 pb-3 pt-1 text-[13px] text-[var(--text-muted)]">
              {signedIn
                ? "Clearing this browser's data removes them. A file moved into your account is kept there."
                : "These files are only in this browser. Clearing its data removes them."}
            </p>
            <ul className="border-t border-[var(--border-1)]">
              {files.map((file) => (
                <li
                  key={file.id}
                  data-testid="device-file-row"
                  className="border-b border-[var(--border-1)] px-2 last:border-b-0"
                >
                  <div className="flex items-center gap-2">
                    {signedIn ? (
                      <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3">
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{file.name}</span>
                        <span className="hidden shrink-0 text-[12px] text-[var(--text-muted)] sm:inline">
                          {dateText(file.updatedAt)} · {sizeText(file.size)}
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          showFileInAddress(file.id);
                          void openFile(file.id);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-3 py-3 text-left"
                      >
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{file.name}</span>
                        <span className="shrink-0 text-[12px] text-[var(--text-muted)]">
                          {dateText(file.updatedAt)} · {sizeText(file.size)}
                        </span>
                      </button>
                    )}
                    {signedIn ? (
                      <button
                        type="button"
                        disabled={moving !== null}
                        aria-busy={moving?.id === file.id}
                        onClick={() => void moveFile(file.id)}
                        className="flex h-8 shrink-0 items-center rounded-md bg-[var(--accent)] px-3 text-[13px] font-semibold disabled:opacity-60 aria-busy:cursor-progress aria-busy:opacity-100"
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
                      className="flex h-8 shrink-0 items-center rounded-md px-3 text-[13px] text-[var(--text-secondary)] hover:text-[var(--destructive)]"
                    >
                      Delete
                    </button>
                  </div>
                  {moveError?.id === file.id ? (
                    <p role="alert" className="px-3 pb-3 text-[13px] text-[var(--destructive)]">
                      {moveError.reason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {moveError && !files?.some((file) => file.id === moveError.id) ? (
          <p role="alert" className="text-[13px] text-[var(--destructive)]">
            {moveError.reason}
          </p>
        ) : null}

        {signedIn ? null : (
          <p className="text-[13px] leading-6 text-[var(--text-muted)]">
            A walkthrough with nodes, photos, recording and sharing needs an account.{" "}
            <SignInLink view="create" className="font-semibold text-[var(--accent)] hover:underline active:text-[var(--accent-pressed)]">
              Create one
            </SignInLink>
            .
          </p>
        )}
      </div>
    </main>
  );
}
