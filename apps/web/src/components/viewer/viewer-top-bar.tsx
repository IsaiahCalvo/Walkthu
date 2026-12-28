"use client";

import { useState } from "react";
import { RecordingToggle } from "./recording-toggle";
import { NativeShellRecordingToggle } from "./native-shell-recording-toggle";
import { nativeShellRecords } from "@/lib/native-shell-recording";
import { useViewerMode } from "./viewer-mode";
import { fmtLongDate } from "@/components/upload/home/home-formatters";
import { formatExpiryLabel } from "@/lib/share-links";
import type { AudioRecordingRecord, FloorRecord } from "@/lib/walkthroughs";
import { PinnedToolsToggle } from "./pinned-tools-toggle";
import { TabDownload } from "./tab-download";
import { ViewerShareMenu } from "./viewer-share-menu";
import { usePhoneWidth } from "./use-phone-width";
import { PhoneBackButton } from "./phone-walk-frame";

type Props = {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  activeRecordingId: string | null;
  activeRecordingPausedAt: string | null;
  onActiveRecordingChange: (recordingId: string | null) => void;
  onActiveRecordingPausedChange: (paused: boolean) => void;
  onRecordingCompleted?: (record: AudioRecordingRecord) => void;
};

export function ViewerTopBar({
  walkthroughId,
  title,
  floors,
  activeFloorId,
  activeRecordingId,
  activeRecordingPausedAt,
  onActiveRecordingChange,
  onActiveRecordingPausedChange,
  onRecordingCompleted,
}: Props) {
  const { mode, shareCreatedAt, shareExpiresAt, invite, locked = false } = useViewerMode();
  // A locked document keeps Share; the strip under the bars says it is locked.
  const isReadonly = mode === "readonly" && !locked;
  const isPhone = usePhoneWidth();
  // Inside Walkthru's phone app the phone records (KAL-966), so a take keeps
  // going with the screen off. Fixed for the page's life: the shell is.
  const [phoneRecords] = useState(() => nativeShellRecords());
  return (
    <div
      data-testid="viewer-top-bar"
      className="flex min-w-max items-center justify-end gap-2 phone:gap-1"
    >
      <PhoneBackButton />
      <span className="sr-only">{title}</span>

      {isReadonly ? (
        <>
        <div
          data-testid="viewer-readonly-banner"
          className="flex items-center gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          {invite ? (
            <span>
              {/* On the narrowest phones the badge keeps its lock and
                  name only (markup-chrome.css, data-readonly-word). */}
              <span data-readonly-word="">View only</span>
              <span className="phone:hidden">. Ask the owner if you need to edit.</span>
            </span>
          ) : (
          <span>
            {/* One word for both, as Survey's: View only. */}
            <span data-readonly-word="">View only</span>
            {/* The dates don't fit a phone's bar; they would push it wide. */}
            <span className="phone:hidden">
              {shareCreatedAt
                ? `. Shared ${fmtLongDate(shareCreatedAt)}`
                : ""}
              {shareExpiresAt !== undefined
                ? `, ${formatExpiryLabel(shareExpiresAt ?? null).toLowerCase()}`
                : ""}
            </span>
          </span>
          )}
        </div>
        {/* They can't change it or share it, but they can print it and take a copy, as in Survey (KAL-1001). */}
        {isPhone ? null : (
          <ViewerShareMenu walkthroughId={walkthroughId} title={title} floors={floors} activeFloorId={activeFloorId} />
        )}
        </>
      ) : (
        <div className="flex items-center gap-[var(--chrome-gap)] phone:gap-1">
          {/* Survey's right-hand cluster (SUITE-RULES, "Where things sit"):
              pinned tools, then Share with export inside. Start, Walkthru's
              own main action, stays last. */}
          {locked ? null : <PinnedToolsToggle />}
          {/* On a phone Share sits at the foot of the left rail, above More
              (phone-rail-foot.tsx). Mounted once, so saving back runs once. */}
          {isPhone ? null : (
            <TabDownload walkthroughId={walkthroughId} title={title} floors={floors} activeFloorId={activeFloorId} />
          )}
          {isPhone ? null : (
            <ViewerShareMenu
              walkthroughId={walkthroughId}
              title={title}
              floors={floors}
              activeFloorId={activeFloorId}
            />
          )}
          {/* A take already running when the document was locked can still be
              stopped and kept. */}
          {locked && !activeRecordingId ? null : <span className="chrome-divider phone:hidden" aria-hidden="true" />}
          {locked && !activeRecordingId ? null : phoneRecords ? (
            <NativeShellRecordingToggle walkthroughId={walkthroughId} onRecordingCompleted={onRecordingCompleted} />
          ) : (
            <RecordingToggle
              walkthroughId={walkthroughId}
              activeRecordingId={activeRecordingId}
              activeRecordingPausedAt={activeRecordingPausedAt}
              onActiveRecordingChange={onActiveRecordingChange}
              onActiveRecordingPausedChange={onActiveRecordingPausedChange}
              onRecordingCompleted={onRecordingCompleted}
            />
          )}
        </div>
      )}
    </div>
  );
}
