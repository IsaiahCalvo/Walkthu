"use client";

// Signed in, with PDFs still kept on this device (KAL-673): move them into
// the account. `/try?file=<id>`, where sign-in comes back to, moves that one
// at once.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { PAGE_CARD, PAGE_COUNT, PAGE_TITLE, PICK_ON, buttonClass } from "@/components/upload/home/home-control-classes";
import { fmtLongDate, fmtSize } from "@/components/upload/home/home-formatters";
import type { DeviceWalkthrough } from "@/lib/device-walkthrough/model";
import { moveToAccount } from "@/lib/device-walkthrough/move-to-account-client";
import { listDeviceWalkthroughs, removeDeviceWalkthrough } from "@/lib/device-walkthrough/store";
import { inNativeShell } from "@/lib/native-shell-session";
import { fileAddress, fileIdFromLocation } from "./file-address";

type Moving = { id: string; percent: number | null };

export function DeviceMove() {
  const router = useRouter();
  const [files, setFiles] = useState<DeviceWalkthrough[] | null>(null);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [moveError, setMoveError] = useState<{ id: string; reason: string } | null>(null);
  const movingRef = useRef(false);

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

  useEffect(() => {
    const asked = fileIdFromLocation();
    void refreshFiles();
    if (!asked) return;
    window.history.replaceState(null, "", fileAddress(window.location.href, null));
    void moveFile(asked);
  }, [moveFile, refreshFiles]);

  // Nothing left on this device: the account is home.
  useEffect(() => {
    if (files && files.length === 0 && !moving && !moveError) router.replace("/");
  }, [files, moveError, moving, router]);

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

  const where = inNativeShell() ? "on this phone" : "in this browser";
  return (
    <main className="viewer-editorial flex h-full min-h-0 bg-[var(--paper-deep)] text-[var(--ink)] max-sm:flex-col">
      {confirmDialog}
      <nav
        aria-label="Walkthru"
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
          <span className="tabular-nums text-[var(--ink-muted)]">{files?.length ?? 0}</span>
        </span>
        <div className="mt-auto border-t border-[var(--rule)] pt-2 max-sm:ml-auto max-sm:mt-0 max-sm:border-t-0 max-sm:pt-0">
          <Link href="/" className={`${buttonClass("ghost", "md")} w-full`}>
            My walkthroughs
          </Link>
        </div>
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <header className="shrink-0 px-[18px] pb-3 pt-4 max-sm:px-3">
          <h1 className={PAGE_TITLE}>Move your PDFs into your account</h1>
          <p className={`mt-2 ${PAGE_COUNT}`}>
            {`These PDFs are only ${where}. Move one into your account to keep it, with its marks and pages.`}
          </p>
        </header>

        <section data-testid="device-move" className={`mx-2 mb-2 flex min-h-[320px] flex-1 flex-col overflow-hidden ${PAGE_CARD}`}>
          {moveError && !files?.some((file) => file.id === moveError.id) ? (
            <p role="alert" className="border-b border-[var(--rule)] px-[18px] py-2.5 text-[12px] text-[var(--danger-text)]">
              {moveError.reason}
            </p>
          ) : null}
          {files && files.length > 0 ? (
            <>
              <ul>
                {files.map((file) => (
                  <li key={file.id} data-testid="device-file-row" className="border-b border-[var(--rule)]">
                    <div className="flex min-h-[52px] items-center gap-2 pr-3">
                      <div className="flex min-w-0 flex-1 items-center gap-3 px-[18px] py-2">
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--ink)]">{file.name}</span>
                        <span className="hidden shrink-0 text-[12px] tabular-nums text-[var(--ink-muted)] sm:inline">
                          {fmtLongDate(file.updatedAt)} · {fmtSize(file.size)}
                        </span>
                      </div>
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
              <p className="mt-auto px-[18px] py-3 text-[12px] text-[var(--ink-muted)]">
                {`${inNativeShell() ? "Removing the app" : "Clearing this browser's data"} removes them. A file moved into your account is kept there.`}
              </p>
            </>
          ) : null}
        </section>
      </div>
    </main>
  );
}
