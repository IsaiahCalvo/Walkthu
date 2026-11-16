"use client";

import { useRef, useState } from "react";
import { deriveWalkthroughName } from "@walkthrough/shared";
import { fmtBytes } from "./home-formatters";
import dynamic from "next/dynamic";
import { useWebFeatureOn } from "@/lib/use-web-feature";

// Loaded only when someone opens it, so the home page stays small.
const OneDrivePicker = dynamic(() => import("../onedrive-picker").then((m) => m.OneDrivePicker), { ssr: false });

export function NewWalkthroughPanel({
  onUpload,
  disabled,
  uploadError,
  onRetry,
}: {
  onUpload: (f: File) => void;
  disabled: boolean;
  uploadError: string | null;
  onRetry: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const oneDriveOn = useWebFeatureOn("onedrive");
  const [driveOpen, setDriveOpen] = useState(false);

  function pick(f: File | null | undefined) {
    if (!f) return;
    setFile(f);
  }

  return (
    <aside className="sticky top-6 self-start">
      <div
        className="overflow-hidden rounded-[2px] border"
        style={{ background: "var(--paper)", borderColor: "var(--rule)" }}
      >
        <div
          className="border-b px-5 pb-4 pt-5"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-baseline justify-between">
            <p
              className="font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              New walkthrough
            </p>
            <p
              className="font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-quiet)" }}
            >
              01
            </p>
          </div>
          <h2
            className="mt-1.5 text-[20px] font-medium leading-[1.15] tracking-[-0.01em]"
            style={{ color: "var(--ink)" }}
          >
            Drop a floor&nbsp;plan.
            <br />
            Start placing nodes.
          </h2>
        </div>

        <div className="p-5">
          {!file ? (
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
              className="relative cursor-pointer rounded-[2px] border-2 border-dashed px-6 py-14 transition-all"
              style={{
                borderColor: over ? "var(--accent)" : "var(--rule-strong)",
                background: over
                  ? "var(--accent-tint)"
                  : "var(--paper-deep)",
              }}
              data-testid="dropzone"
              data-state={over ? "dragging-over" : "idle"}
            >
              <div className="flex flex-col items-center text-center">
                <svg
                  viewBox="0 0 32 32"
                  className="h-7 w-7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <path d="M16 22 V8 M10 14 L16 8 L22 14" />
                  <path d="M6 22 V25 A2 2 0 0 0 8 27 H24 A2 2 0 0 0 26 25 V22" />
                </svg>
                <p
                  className="mt-3 text-[13.5px]"
                  style={{ color: "var(--ink)" }}
                >
                  <span className="font-medium">Drop a file</span>
                  <span style={{ color: "var(--ink-muted)" }}>
                    {" "}or click to browse
                  </span>
                </p>
                <p
                  className="mt-1.5 text-[12px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  PDF, image, or aerial shot
                </p>
                <div
                  className="mt-4 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  {[".pdf", ".jpg", ".png", ".heic"].map((ext) => (
                    <span
                      key={ext}
                      className="rounded-[2px] border px-1.5 py-0.5"
                      style={{ borderColor: "var(--rule-strong)" }}
                    >
                      {ext}
                    </span>
                  ))}
                </div>
              </div>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/png,image/jpeg,image/heic,image/heif"
                className="hidden"
                onChange={(e) => pick(e.target.files?.[0])}
              />
            </div>
          ) : null}
          {!file && oneDriveOn ? (
            <button
              type="button"
              onClick={() => setDriveOpen(true)}
              className="mt-2 w-full rounded-[2px] border py-2 text-[12.5px]"
              style={{ borderColor: "var(--rule-strong)", color: "var(--ink)" }}
            >
              Open from OneDrive or SharePoint
            </button>
          ) : null}
          {driveOpen ? (
            <OneDrivePicker onPicked={(f) => pick(f)} onClose={() => setDriveOpen(false)} />
          ) : null}
          {file ? (
            <div
              className="rounded-[2px] border p-4"
              style={{
                borderColor: "var(--rule)",
                background: "var(--paper-deep)",
              }}
            >
              <div className="flex items-start gap-3">
                <div
                  className="flex h-12 w-10 shrink-0 items-center justify-center rounded-[2px] border font-mono text-[9px] uppercase tracking-[0.06em]"
                  style={{
                    background: "var(--paper)",
                    borderColor: "var(--rule)",
                    color: "var(--ink-muted)",
                  }}
                >
                  {(file.name.split(".").pop() || "?").toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-[13px] font-medium"
                    style={{ color: "var(--ink)" }}
                  >
                    {file.name}
                  </p>
                  <p
                    className="mt-0.5 font-mono text-[11px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {fmtBytes(file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Remove file"
                  onClick={() => setFile(null)}
                  className="px-1 text-[18px] leading-none"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  ×
                </button>
              </div>
              <div
                className="mt-3 border-t pt-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <p
                  className="font-mono text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--ink-quiet)" }}
                >
                  Will be named
                </p>
                <p className="mt-1 text-[14px]" style={{ color: "var(--ink)" }}>
                  {deriveWalkthroughName({ fileName: file.name })}
                </p>
              </div>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              if (!file) return;
              onUpload(file);
              setFile(null);
            }}
            disabled={!file || disabled}
            className="mt-4 w-full rounded-[2px] py-2.5 text-[13px] font-medium transition-colors"
            style={{
              background:
                !file || disabled ? "var(--paper-deep)" : "var(--ink)",
              color:
                !file || disabled ? "var(--ink-quiet)" : "var(--paper)",
              border:
                !file || disabled ? "1px solid var(--rule)" : "1px solid var(--ink)",
              cursor: !file || disabled ? "not-allowed" : "pointer",
            }}
          >
            Open walkthrough →
          </button>

          {uploadError ? (
            <div
              role="alert"
              className="mt-3 rounded-[2px] border p-3 text-[12px]"
              style={{
                borderColor: "var(--accent)",
                background: "var(--accent-tint)",
                color: "var(--ink)",
              }}
            >
              <p>{uploadError}</p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-1 font-mono text-[11px] uppercase tracking-[0.08em]"
                style={{ color: "var(--accent)" }}
              >
                Retry →
              </button>
            </div>
          ) : null}
        </div>

      </div>
    </aside>
  );
}
