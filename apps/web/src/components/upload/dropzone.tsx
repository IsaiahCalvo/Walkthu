"use client";

import { CloseIcon } from "@/components/ui/action-icons";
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
      data-state={
        isDragging ? "dragging-over" : selected ? "file-selected" : "idle"
      }
      onDragEnter={(e) => {
        if (disabled) return;
        e.preventDefault();
        setDragDepth((d) => d + 1);
      }}
      onDragOver={(e) => {
        if (disabled) return;
        // CRITICAL — without this, drop never fires
        // (RESEARCH.md "Don't Hand-Roll" trap).
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (disabled) return;
        e.preventDefault();
        setDragDepth((d) => Math.max(0, d - 1));
      }}
      onDrop={(e) => {
        if (disabled) return;
        e.preventDefault();
        setDragDepth(0);
        const file = e.dataTransfer.files?.[0];
        if (file) handleFile(file);
      }}
      className={`
        relative rounded-lg border-2 border-dashed
        px-4 py-8 text-center transition-colors
        ${
          disabled
            ? "cursor-not-allowed border-[var(--border-2)] bg-[var(--bg-well)] opacity-50"
            : isDragging
              ? "border-[var(--accent)] bg-[var(--accent-bg-hover)]"
              : "border-[var(--border-2)] bg-[var(--bg-well)] hover:border-[var(--accent)] hover:bg-[var(--accent-bg-hover)]"
        }
      `}
    >
      <input
        ref={inputRef}
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        className="sr-only"
        accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.vsdx,.pdf,.png,.jpg,.jpeg,.heic"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
      />
      <button
        type="button"
        disabled={disabled}
        data-plain-states=""
        aria-label="Choose walkthrough floor plan file"
        onClick={openFilePicker}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          openFilePicker();
        }}
        className="block w-full cursor-pointer text-center disabled:cursor-not-allowed"
      >
        <div className="text-[36px]" aria-hidden="true">⬆</div>
        <p className="mt-3 text-[13px] font-semibold text-[var(--text-primary)]">
          Drop a file here, or click to browse
        </p>
        <p className="mt-1 text-[12px] text-[var(--text-muted)]">
          PDF (multi-page floors), image, or aerial shot
        </p>
        <p className="mt-2 text-[12px] text-[var(--text-muted)]">
          .pdf{" · "}.jpg{" · "}.png{" · "}.heic
        </p>
      </button>
      {selected ? (
        <div className="mt-4 flex items-start justify-between gap-2 rounded-lg border border-[var(--accent)] bg-[var(--accent-bg-hover)] px-4 py-3 text-left text-[13px] text-[var(--text-primary)]">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{selected.name}</p>
            <p className="text-[12px] text-[var(--text-muted)]">
              {formatBytes(selected.size)}
              {" · "}will be named &ldquo;
              {deriveWalkthroughName({ fileName: selected.name })}&rdquo;
            </p>
          </div>
          <button
            type="button"
            aria-label="Remove file"
            disabled={disabled}
            onClick={() => {
              setSelected(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
            className="shrink-0 rounded px-1 text-[var(--text-muted)] enabled:hover:text-[var(--text-primary)] disabled:cursor-not-allowed"
          >
            <CloseIcon size={13} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
