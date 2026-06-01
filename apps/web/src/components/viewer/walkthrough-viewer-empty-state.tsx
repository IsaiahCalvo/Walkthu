"use client";

import { useRef } from "react";
import { addFloorPlanAction } from "@/app/actions/walkthrough-upload-actions";

type WalkthroughViewerEmptyStateProps = {
  walkthroughId: string;
};

export function WalkthroughViewerEmptyState({
  walkthroughId,
}: WalkthroughViewerEmptyStateProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
        <form ref={formRef} action={addFloorPlanAction} className="mt-6">
          <input type="hidden" name="walkthroughId" value={walkthroughId} />
          <input type="hidden" name="floorName" value="Floor 1" />
          <input type="hidden" name="levelIndex" value="0" />
          <input
            ref={fileRef}
            type="file"
            name="floorPlan"
            className="sr-only"
            accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.pdf,.png,.jpg,.jpeg,.heic"
            onChange={() => {
              formRef.current?.requestSubmit();
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-[14px] font-semibold text-white hover:opacity-90"
          >
            Add floor
          </button>
        </form>
      </div>
    </div>
  );
}
