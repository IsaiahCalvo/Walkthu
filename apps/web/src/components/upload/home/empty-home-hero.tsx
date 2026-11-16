"use client";

import { useRef, useState } from "react";
import type { TemplateRecord } from "@/lib/walkthroughs";

// ───────────────────────────────────────────────────────────────────────────
// Empty home — first-run hero
// ───────────────────────────────────────────────────────────────────────────

export function EmptyHomeHero({
  templates,
  onUpload,
  uploadDisabled,
  uploadError,
  onRetryUpload,
  onJumpToTemplates,
}: {
  templates: TemplateRecord[];
  onUpload: (f: File) => void;
  uploadDisabled: boolean;
  uploadError: string | null;
  onRetryUpload: () => void;
  onJumpToTemplates: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const teaser = templates.slice(0, 3);

  function pick(file: File | null | undefined) {
    if (!file) return;
    onUpload(file);
  }

  return (
    <main
      className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-10 py-10"
      style={{ minHeight: 0 }}
    >
      <section className="grid items-end gap-12 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p
            className="font-mono text-[10.5px] uppercase tracking-[0.18em]"
            style={{ color: "var(--ink-quiet)" }}
          >
            First walkthrough · let&rsquo;s begin
          </p>
          <h1
            className="mt-2.5 text-[44px] font-medium leading-[1.04] tracking-[-0.025em] max-sm:text-[32px] [@media(max-height:500px)]:text-[28px]"
            style={{ color: "var(--ink)" }}
          >
            Drop in a plan,
            <br />
            mark what{" "}
            <em
              style={{
                fontStyle: "italic",
                color: "var(--accent)",
                fontWeight: 400,
              }}
            >
              matters
            </em>
            .
          </h1>
          <p
            className="mt-2.5 max-w-[50ch] text-[14.5px] leading-[1.5]"
            style={{ color: "var(--ink-soft)" }}
          >
            Walkthru turns a floor plan into a working surface. Place
            nodes where you saw things, attach photos and audio, hand it
            off as a clean record.
          </p>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className="relative flex min-h-0 flex-col items-center justify-center px-7 py-8 text-center transition-all"
          style={{
            border: `2px dashed ${over ? "var(--accent)" : "var(--rule-strong)"}`,
            background: over ? "var(--accent-tint)" : "var(--paper-deep)",
            cursor: uploadDisabled ? "not-allowed" : "pointer",
            opacity: uploadDisabled ? 0.6 : 1,
          }}
          data-testid="dropzone"
          data-variant="empty-home"
          data-state={over ? "dragging-over" : "idle"}
        >
          <div
            className="mb-3 flex h-11 w-11 items-center justify-center"
            style={{
              border: "1px solid var(--rule-strong)",
              color: "var(--ink-soft)",
            }}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-[22px] w-[22px]"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 16V4M12 4l-5 5M12 4l5 5" />
              <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
            </svg>
          </div>
          <h2
            className="mb-1 text-[18px] font-medium tracking-[-0.01em]"
            style={{ color: "var(--ink)" }}
          >
            Drop a floor plan to start
          </h2>
          <p
            className="m-0 text-[12.5px]"
            style={{ color: "var(--ink-muted)" }}
          >
            or click anywhere to choose from your device
          </p>
          <div
            className="mt-3.5 flex w-full justify-center gap-5 border-t pt-3.5 font-mono text-[10px] uppercase tracking-[0.1em]"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
          >
            <span>PDF</span>
            <span>PNG / JPG</span>
            <span>HEIC</span>
            <span>Multi-page</span>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/png,image/jpeg,image/heic,image/heif"
            className="hidden"
            disabled={uploadDisabled}
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </div>
      </section>

      {uploadError ? (
        <div
          role="alert"
          className="px-3 py-2 text-[13px]"
          style={{
            border: "1px solid var(--accent)",
            background: "var(--accent-tint)",
            color: "var(--ink)",
          }}
        >
          <span className="mr-2">{uploadError}</span>
          <button
            type="button"
            onClick={onRetryUpload}
            className="font-mono text-[11px] uppercase tracking-[0.08em]"
            style={{ color: "var(--accent)" }}
          >
            Retry →
          </button>
        </div>
      ) : null}

      <section
        className="grid gap-8 lg:grid-cols-[1.4fr_1fr]"
        style={{ minHeight: 0 }}
      >
        <div
          className="grid"
          style={{
            gridTemplateRows: "repeat(3, 1fr)",
            borderTop: "1px solid var(--rule)",
            borderBottom: "1px solid var(--rule)",
          }}
        >
          {[
            {
              num: "01 · Upload",
              title: "Drop a plan",
              body: "Single file or multi-page PDF. Each page becomes a sheet in the rail.",
            },
            {
              num: "02 · Walk",
              title: "Place a node",
              body: "On the field app, tap where you are. Photos, audio, and notes attach to that spot. Works offline.",
            },
            {
              num: "03 · Hand off",
              title: "Share the record",
              body: "Read-only link with expiry, or export the full report as PDF.",
            },
          ].map((step, i) => (
            <div
              key={step.num}
              className="grid items-start gap-4 py-3.5"
              style={{
                gridTemplateColumns: "120px 1fr",
                borderBottom: i < 2 ? "1px solid var(--rule)" : "0",
              }}
            >
              <span
                className="pt-0.5 font-mono text-[10.5px] uppercase tracking-[0.14em]"
                style={{ color: "var(--accent)" }}
              >
                {step.num}
              </span>
              <div>
                <h3
                  className="mb-0.5 text-[14px] font-medium tracking-[-0.005em]"
                  style={{ color: "var(--ink)" }}
                >
                  {step.title}
                </h3>
                <p
                  className="m-0 text-[12.5px] leading-[1.45]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {step.body}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex min-h-0 flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-4">
            <h3
              className="m-0 text-[14px] font-medium tracking-[-0.005em]"
              style={{ color: "var(--ink)" }}
            >
              Or start from a template
            </h3>
            <button
              type="button"
              onClick={onJumpToTemplates}
              className="font-mono text-[10.5px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-muted)" }}
            >
              All templates →
            </button>
          </div>

          {teaser.length === 0 ? (
            <div
              className="border border-dashed py-10 text-center text-[13px]"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-muted)",
              }}
            >
              No templates yet — make one in the Templates tab.
            </div>
          ) : (
            <div
              className="grid gap-2"
              style={{
                gridTemplateRows: `repeat(${teaser.length}, 1fr)`,
              }}
            >
              {teaser.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={onJumpToTemplates}
                  className="grid items-center gap-3.5 px-3.5 py-3 text-left transition-colors"
                  style={{
                    gridTemplateColumns: "90px 1fr auto",
                    border: "1px solid var(--rule)",
                    background: "var(--paper)",
                  }}
                >
                  <span
                    className="font-mono text-[9.5px] uppercase tracking-[0.14em]"
                    style={{ color: "var(--ink-quiet)" }}
                  >
                    {t.description?.split(" ")[0] ?? "Template"}
                  </span>
                  <h4
                    className="m-0 truncate text-[13.5px] font-medium"
                    style={{ color: "var(--ink)" }}
                  >
                    {t.name}
                  </h4>
                  <span
                    className="font-mono text-[10.5px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {t.nodeTypes.length === 0
                      ? "Empty"
                      : `${t.nodeTypes.length} nodes`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
