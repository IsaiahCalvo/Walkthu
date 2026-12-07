"use client";

import { useRef, useState } from "react";
import { uploadFloorPlanToWalkthrough } from "@/lib/upload-flow";

type WalkthroughViewerEmptyStateProps = {
  walkthroughId: string;
};

export function WalkthroughViewerEmptyState({
  walkthroughId,
}: WalkthroughViewerEmptyStateProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function uploadSelectedFile(file: File) {
    setUploading(true);
    setError(null);
    const result = await uploadFloorPlanToWalkthrough({
      walkthroughId,
      floorName: "Floor 1",
      levelIndex: 0,
      file,
      onProgress: () => {},
    });
    if (!result.ok) {
      setError(result.reason);
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    window.location.assign(`/walkthroughs/${result.walkthroughId}`);
  }

  return (
    <div
      data-testid="viewer-empty-state"
      className="flex h-full min-h-[60vh] items-center justify-center px-6"
    >
      <div className="w-[420px] max-w-full rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-8 text-center">
        <div className="text-[40px]">🗺️</div>
        <h2 className="mt-3 text-[18px] font-semibold text-[var(--text-primary)]">
          This walkthrough is empty
        </h2>
        <p className="mt-2 text-[13px] text-[var(--text-muted)]">
          Add a floor plan to get started, or delete this walkthrough from Home.
        </p>
        <div className="mt-6">
          <input
            ref={fileRef}
            type="file"
            aria-label="Choose a floor plan"
            className="sr-only"
            accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.vsdx,.pdf,.png,.jpg,.jpeg,.heic"
            disabled={uploading}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void uploadSelectedFile(file);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-[14px] font-semibold text-[var(--on-accent)] hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
          >
            {uploading ? "Preparing plan…" : "Add plan"}
          </button>
          {error ? (
            <p role="alert" className="mt-3 text-[12px] text-[var(--danger-text)]">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
