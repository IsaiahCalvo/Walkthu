"use client";

import { useRef, useState } from "react";
import { deriveWalkthroughName } from "@walkthrough/shared";

function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

type DropzoneProps = {
  variant: "home" | "in-walkthrough";
  onFilePicked: (file: File) => void;
  disabled?: boolean;
};

export function Dropzone({ variant, onFilePicked, disabled }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragDepth, setDragDepth] = useState(0);
  const [selected, setSelected] = useState<File | null>(null);
  const isDragging = dragDepth > 0;

  function handleFile(file: File) {
    setSelected(file);
    onFilePicked(file);
  }

  function openFilePicker() {
    if (disabled) return;
    inputRef.current?.click();
  }

  return (
    <div
      data-testid="dropzone"
      data-variant={variant}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled ? "true" : undefined}
      aria-label="Choose walkthrough floor plan file"
      data-state={
        isDragging ? "dragging-over" : selected ? "file-selected" : "idle"
      }
      onDragEnter={(e) => {
        e.preventDefault();
        setDragDepth((d) => d + 1);
      }}
      onDragOver={(e) => {
        // CRITICAL — without this, drop never fires
        // (RESEARCH.md "Don't Hand-Roll" trap).
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragDepth((d) => Math.max(0, d - 1));
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragDepth(0);
        const file = e.dataTransfer.files?.[0];
        if (file) handleFile(file);
      }}
      onClick={openFilePicker}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        openFilePicker();
      }}
      className={`
        relative cursor-pointer rounded-lg border-2 border-dashed
        px-4 py-8 text-center transition-colors
        ${
          isDragging
            ? "border-[var(--accent)] bg-[var(--accent-bg-hover)]"
            : "border-[var(--border-2)] bg-[var(--bg-well)] hover:border-[var(--accent)] hover:bg-[var(--accent-bg-hover)]"
        }
        ${disabled ? "pointer-events-none opacity-50" : ""}
      `}
    >
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.pdf,.png,.jpg,.jpeg,.heic"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
      />
      <div className="text-[36px]">⬆</div>
      <p className="mt-3 text-[13px] font-semibold text-[var(--text-primary)]">
        Drop a file here, or click to browse
      </p>
      <p className="mt-1 text-[12px] text-[var(--text-muted)]">
        PDF (multi-page floors), image, or aerial shot
      </p>
      <p className="mt-2 text-[12px] text-[var(--text-muted)]">
        .pdf{" · "}.jpg{" · "}.png{" · "}.heic
      </p>
      {selected ? (
        <div className="mt-4 rounded-lg border border-[var(--accent)] bg-[var(--accent-bg-hover)] px-4 py-3 text-left text-[13px] text-[var(--text-primary)]">
          <button
            type="button"
            aria-label="Remove file"
            onClick={(e) => {
              e.stopPropagation();
              setSelected(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
            className="float-right text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            ×
          </button>
          <p className="font-semibold">{selected.name}</p>
          <p className="text-[12px] text-[var(--text-muted)]">
            {formatBytes(selected.size)}
            {" · "}will be named &ldquo;
            {deriveWalkthroughName({ fileName: selected.name })}&rdquo;
          </p>
        </div>
      ) : null}
    </div>
  );
}
