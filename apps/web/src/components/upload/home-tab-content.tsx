"use client";

import { useState, useTransition } from "react";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { Dropzone } from "./dropzone";
import { UploadBanner } from "./upload-banner";
import { UploadProgressOverlay } from "./upload-progress-overlay";
import { uploadAndCreateWalkthrough } from "@/lib/upload-flow";

type Walkthrough = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
};

export function HomeTabContent({
  walkthroughs,
}: {
  user: { id: string; email: string | null };
  walkthroughs: Walkthrough[];
}) {
  const [selected, setSelected] = useState<File | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "in-flight" | "opening" | "error"
  >("idle");
  const [percent, setPercent] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();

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

  async function handleUpload() {
    if (!selected) return;
    setPhase("in-flight");
    setPercent(0);
    setErrorMessage(null);

    const result = await uploadAndCreateWalkthrough({
      file: selected,
      onProgress: (p) => setPercent(p.percent),
    });

    if (!result.ok) {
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
        deriveWalkthroughName({ fileName: selected.name }),
      );
      setPhase("idle");
      setSelected(null);
    }, 600);
  }

  const isEmpty = walkthroughs.length === 0;
  const heading = "Your walkthroughs";
  const subline = isEmpty
    ? "Drop a floor plan to start your first one."
    : "Open one to keep working, or start a new one on the right.";

  return (
    <div
      data-testid="home-tab-content"
      className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <main className="mx-auto grid w-full max-w-[1200px] gap-6 px-8 py-8 lg:grid-cols-[1fr_380px]">
        <section className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight">{heading}</h1>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">{subline}</p>

          <div className="mt-6 grid gap-3">
            {isEmpty ? (
              <div className="rounded-lg border border-dashed border-[var(--border-2)] bg-[var(--bg-chrome)] p-8 text-[12px] text-[var(--text-muted)]">
                Nothing here yet — upload a file on the right.
              </div>
            ) : (
              walkthroughs.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => openWalkthroughTab(w.id, w.name)}
                  data-walkthrough-card={w.id}
                  className="text-left rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-4 transition hover:border-[var(--accent)]"
                >
                  <div className="flex items-start justify-between gap-3">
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
                  <p className="mt-3 text-[12px] text-[var(--text-muted)]">
                    Updated {new Date(w.updated_at).toLocaleString()}
                  </p>
                </button>
              ))
            )}
          </div>
        </section>

        <aside className="min-w-0 rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6">
          <h2 className="text-[15px] font-semibold">Start a new walkthrough</h2>
          <p className="mt-2 text-[13px] text-[var(--text-muted)]">
            Just upload your floor plan. We&rsquo;ll name it from the file and
            you can add details later.
          </p>

          <div className="mt-4">
            <Dropzone
              variant="home"
              onFilePicked={(f) => setSelected(f)}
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
                    void handleUpload();
                  });
                }
              }}
            />
          ) : null}

          <button
            type="button"
            disabled={
              !selected || phase === "in-flight" || phase === "opening"
            }
            onClick={() => void handleUpload()}
            className="mt-4 w-full rounded-md bg-[var(--accent)] px-4 py-2 text-[15px] font-semibold text-white disabled:opacity-50"
          >
            Open walkthrough
          </button>

          <hr className="my-5 border-[var(--border-1)]" />

          <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">
            What happens next
          </h3>
          <ul className="mt-2 space-y-1 text-[13px] text-[var(--text-muted)]">
            <li>{"• "}Walkthrough is named from your file</li>
            <li>{"• "}Open it like a PDF and start placing pins</li>
            <li>{"• "}Rename or add an address anytime</li>
          </ul>
        </aside>
      </main>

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
