"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { Dropzone } from "./dropzone";
import { UploadBanner } from "./upload-banner";
import { UploadProgressOverlay } from "./upload-progress-overlay";
import { TemplatesPanel } from "./templates-panel";
import { uploadAndCreateWalkthrough } from "@/lib/upload-flow";
import { deleteWalkthroughsAction } from "@/app/actions";
import type { TemplateRecord } from "@/lib/walkthroughs";

type Walkthrough = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
};

export function HomeTabContent({
  walkthroughs,
  templates,
}: {
  user: { id: string; email: string | null };
  walkthroughs: Walkthrough[];
  templates: TemplateRecord[];
}) {
  const [selected, setSelected] = useState<File | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "in-flight" | "opening" | "error"
  >("idle");
  const [percent, setPercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Plan 02-06 FIX 2: select-mode state.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePending, startDeleteTransition] = useTransition();
  const router = useRouter();

  function openWalkthroughTab(id: string, name: string) {
    // Plan 03 wires <TabShell> to listen for this event.
    window.dispatchEvent(
      new CustomEvent("walkthrough.open", {
        detail: { walkthroughId: id, name },
      }),
    );
    // Fallback: <TabShell> sets window.__walkthroughTabShellMounted = true
    // when it mounts. If that flag is missing, navigate via location.
    const shellMounted = (
      window as { __walkthroughTabShellMounted?: boolean }
    ).__walkthroughTabShellMounted;
    if (!shellMounted) {
      // eslint-disable-next-line react-hooks/immutability -- intentional fallback navigation when Plan 03's tab shell hasn't mounted yet
      window.location.href = `/walkthroughs/${id}`;
    }
  }

  // Plan 02-06 FIX 1: handleUpload now takes the file directly. Dropzone calls
  // this on file pick — no separate "Open walkthrough" button click. The Retry
  // path in UploadBanner still works because we keep `selected` set across the
  // error → retry transition.
  async function handleUpload(file: File) {
    setSelected(file);
    setPhase("in-flight");
    setPercent(0);
    setErrorMessage(null);

    const result = await uploadAndCreateWalkthrough({
      file,
      onProgress: (p) => setPercent(p.percent),
    });

    if (!result.ok) {
      // Plan 02-07 FIX 4: surface the failure in the dev console so silent
      // rollbacks (storage 4xx, signed-URL signing failure, server-side SVG
      // sniff trip, etc.) are visible during `npm run dev`. Production
      // builds keep the same console.error — Sentry/equivalent can pick it
      // up later if we ever wire one up. NEVER fires walkthrough.open here.
      console.error("[upload] failed", {
        ok: result.ok,
        reason: result.reason,
        code: result.code,
        fileName: file.name,
        fileSize: file.size,
      });
      setPhase("error");
      setErrorMessage(result.reason);
      return;
    }

    setPhase("opening");
    // Brief "Opening walkthrough…" pause before the tab opens
    // (UI-SPEC: ~600ms).
    setTimeout(() => {
      openWalkthroughTab(
        result.walkthroughId,
        deriveWalkthroughName({ fileName: file.name }),
      );
      setPhase("idle");
      setSelected(null);
    }, 600);
  }

  // Plan 02-06 FIX 2: select-mode helpers.
  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setDeleteError(null);
  }

  function handleDeleteSelected() {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const confirmed = window.confirm(
      `Delete ${ids.length} walkthrough${ids.length === 1 ? "" : "s"}? This cannot be undone.`,
    );
    if (!confirmed) return;

    startDeleteTransition(async () => {
      setDeleteError(null);
      const result = await deleteWalkthroughsAction(ids);
      if (!result.ok) {
        setDeleteError(result.reason);
        return;
      }
      exitSelectMode();
      router.refresh();
    });
  }

  const isEmpty = walkthroughs.length === 0;
  const heading = "Your walkthroughs";
  const subline = isEmpty
    ? "Drop a floor plan to start your first one."
    : "Open one to keep working, or start a new one on the right.";
  const selectedCount = selectedIds.size;
  const [homeSection, setHomeSection] = useState<"home" | "templates">("home");

  return (
    <div
      data-testid="home-tab-content"
      className="flex h-full min-h-0 bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <nav className="flex w-[88px] shrink-0 flex-col items-center gap-2 border-r border-[var(--border-1)] bg-[var(--bg-chrome)] py-3">
        <button
          type="button"
          aria-label="Home"
          title="Home"
          onClick={() => setHomeSection("home")}
          data-active={homeSection === "home"}
          className={`flex h-12 w-12 items-center justify-center rounded-md text-[20px] ${
            homeSection === "home"
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
          }`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
            <path
              d="M4 11.5 12 5l8 6.5"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
            <path
              d="M7 10.5V19h10v-8.5"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Templates"
          title="Templates"
          onClick={() => setHomeSection("templates")}
          data-active={homeSection === "templates"}
          className={`flex h-12 w-12 items-center justify-center rounded-md ${
            homeSection === "templates"
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
          }`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
            <rect x="4" y="4" width="6" height="6" rx="1.2" fill="currentColor" opacity="0.9" />
            <rect x="14" y="4" width="6" height="6" rx="1.2" fill="currentColor" opacity="0.55" />
            <rect x="4" y="14" width="6" height="6" rx="1.2" fill="currentColor" opacity="0.55" />
            <rect x="14" y="14" width="6" height="6" rx="1.2" fill="currentColor" opacity="0.9" />
          </svg>
        </button>
      </nav>

      {homeSection === "templates" ? (
        <main className="min-h-0 flex-1 overflow-y-auto px-8 py-8">
          <div className="mx-auto w-full max-w-[1200px]">
            <TemplatesPanel templates={templates} />
          </div>
        </main>
      ) : (
        <main className="mx-auto grid min-h-0 w-full max-w-[1200px] flex-1 overflow-y-auto gap-6 px-8 py-8 lg:grid-cols-[1fr_380px]">
        <section className="min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-[22px] font-semibold leading-tight">
                {heading}
              </h1>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                {subline}
              </p>
            </div>
            {!isEmpty ? (
              <div className="flex shrink-0 items-center gap-2">
                {selectMode ? (
                  <button
                    type="button"
                    data-testid="delete-selected-button"
                    disabled={selectedCount === 0 || deletePending}
                    onClick={handleDeleteSelected}
                    className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-3 py-1.5 text-[13px] font-semibold text-[var(--text-primary)] disabled:opacity-50"
                  >
                    Delete ({selectedCount})
                  </button>
                ) : null}
                <button
                  type="button"
                  data-testid="select-mode-toggle"
                  onClick={() =>
                    selectMode ? exitSelectMode() : setSelectMode(true)
                  }
                  className="rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                >
                  {selectMode ? "Cancel" : "Select"}
                </button>
              </div>
            ) : null}
          </div>

          {deleteError ? (
            <div
              role="alert"
              className="mt-3 rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-3 py-2 text-[13px] text-[var(--text-primary)]"
            >
              Couldn&rsquo;t delete: {deleteError}
            </div>
          ) : null}

          <div className="mt-6 grid gap-3">
            {isEmpty ? (
              <div className="rounded-lg border border-dashed border-[var(--border-2)] bg-[var(--bg-chrome)] p-8 text-[12px] text-[var(--text-muted)]">
                Nothing here yet — upload a file on the right.
              </div>
            ) : (
              walkthroughs.map((w) => {
                const isChecked = selectedIds.has(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() =>
                      selectMode
                        ? toggleSelected(w.id)
                        : openWalkthroughTab(w.id, w.name)
                    }
                    data-walkthrough-card={w.id}
                    aria-pressed={selectMode ? isChecked : undefined}
                    className={`relative text-left rounded-lg border bg-[var(--bg-chrome)] p-4 transition ${
                      selectMode && isChecked
                        ? "border-[var(--accent)]"
                        : "border-[var(--border-1)] hover:border-[var(--accent)]"
                    }`}
                  >
                    {selectMode ? (
                      <span
                        data-testid="walkthrough-card-checkbox"
                        data-checked={isChecked ? "true" : "false"}
                        aria-hidden="true"
                        className={`absolute left-3 top-3 inline-flex h-5 w-5 items-center justify-center rounded border ${
                          isChecked
                            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                            : "border-[var(--border-2)] bg-[var(--bg-canvas)] text-transparent"
                        }`}
                      >
                        ✓
                      </span>
                    ) : null}
                    <div
                      className={`flex items-start justify-between gap-3 ${
                        selectMode ? "pl-7" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <h2 className="text-[15px] font-semibold truncate">
                          {w.name}
                        </h2>
                        <p className="mt-1 text-[13px] text-[var(--text-muted)] truncate">
                          {w.address || "No address"}
                        </p>
                      </div>
                      <span className="rounded-full bg-[var(--accent-bg)] px-3 py-1 text-[12px] font-medium text-[#8ab4ff]">
                        Synced
                      </span>
                    </div>
                    <p
                      className={`mt-3 text-[12px] text-[var(--text-muted)] ${
                        selectMode ? "pl-7" : ""
                      }`}
                    >
                      Updated {new Date(w.updated_at).toLocaleString()}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <aside className="grid min-w-0 content-start gap-4">
          <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6">
          <h2 className="text-[15px] font-semibold">Start a new walkthrough</h2>
          <p className="mt-2 text-[13px] text-[var(--text-muted)]">
            Just upload your floor plan. We&rsquo;ll name it from the file and
            you can add details later.
          </p>

          <div className="mt-4">
            <Dropzone
              variant="home"
              onFilePicked={(f) => {
                startTransition(() => {
                  void handleUpload(f);
                });
              }}
              disabled={phase === "in-flight" || phase === "opening"}
            />
          </div>

          {errorMessage ? (
            <UploadBanner
              message={errorMessage}
              onRetry={() => {
                setErrorMessage(null);
                setPhase("idle");
                if (selected) {
                  startTransition(() => {
                    void handleUpload(selected);
                  });
                }
              }}
            />
          ) : null}

          <hr className="my-5 border-[var(--border-1)]" />

          <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">
            What happens next
          </h3>
          <ul className="mt-2 space-y-1 text-[13px] text-[var(--text-muted)]">
            <li>{"• "}Walkthrough is named from your file</li>
            <li>{"• "}Open it like a PDF and start placing pins</li>
            <li>{"• "}Rename or add an address anytime</li>
          </ul>
          </section>
        </aside>
      </main>
      )}

      {(phase === "in-flight" || phase === "opening") && selected ? (
        <UploadProgressOverlay
          derivedName={deriveWalkthroughName({ fileName: selected.name })}
          percent={percent}
          phase={phase === "opening" ? "opening" : "uploading"}
        />
      ) : null}
    </div>
  );
}
