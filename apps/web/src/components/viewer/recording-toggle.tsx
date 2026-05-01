"use client";

// Phase 5 Plan 01 (AUD-01 / AUD-02 + user-asked Start Walkthrough button).
// Drives the audio_recordings lifecycle row from the viewer top bar. NO audio
// data is captured here — Phase 5 mobile (AUD-03) owns the actual recording
// of bytes. This button only flips the lifecycle row's started_at / ended_at
// state and surfaces the recording-status indicator (red pulsing dot).

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  startWalkthroughRecordingAction,
  endWalkthroughRecordingAction,
} from "@/app/actions";

type Props = {
  walkthroughId: string;
  initialActiveRecordingId: string | null;
};

export function RecordingToggle({
  walkthroughId,
  initialActiveRecordingId,
}: Props) {
  // Local optimistic state so the user sees the toggle flip immediately even
  // before `router.refresh()` re-streams the page. Initial value comes from
  // the server-rendered `WalkthroughDetails.activeRecording` so the shape is
  // correct on load (per the user-asked spec).
  const [activeRecordingId, setActiveRecordingId] = useState<string | null>(
    initialActiveRecordingId,
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const isRecording = activeRecordingId !== null;

  const handleClick = () => {
    setError(null);
    startTransition(async () => {
      if (isRecording && activeRecordingId) {
        const result = await endWalkthroughRecordingAction({
          recordingId: activeRecordingId,
        });
        if (!result.ok) {
          setError(result.reason);
          return;
        }
        setActiveRecordingId(null);
      } else {
        const result = await startWalkthroughRecordingAction({
          walkthroughId,
        });
        if (!result.ok) {
          setError(result.reason);
          return;
        }
        setActiveRecordingId(result.recordingId);
      }
      // Pull fresh server state so other components reading
      // `WalkthroughDetails.activeRecording` (and the audioRecordings list)
      // see the new lifecycle row. router.refresh() re-streams the RSC tree
      // without remounting client components — pin layer / canvas state are
      // preserved.
      router.refresh();
    });
  };

  return (
    <div className="flex items-center gap-2" data-testid="recording-toggle">
      {isRecording ? (
        <span
          aria-label="Recording"
          title="Recording"
          data-testid="recording-indicator"
          className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-500"
        />
      ) : null}
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        aria-pressed={isRecording}
        className={`rounded-md border px-3 py-1.5 text-[13px] font-medium transition-colors ${
          isRecording
            ? "border-red-500 bg-red-500 text-white hover:bg-red-600"
            : "border-[var(--accent)] bg-[var(--accent)] text-white hover:opacity-90"
        } disabled:opacity-60`}
      >
        {isRecording ? "Stop Walkthrough" : "Start Walkthrough"}
      </button>
      {error ? (
        <span
          role="alert"
          className="text-[12px] text-[var(--destructive,#dc2626)]"
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}
