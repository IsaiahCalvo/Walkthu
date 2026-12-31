"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "@/lib/back-layer";
import { useDialogFocus } from "@/lib/dialog-focus";
import { shareReason } from "@/lib/walkthrough-lock-copy";
import { useExitPresence } from "@/components/viewer/use-exit-presence";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { fmtLongDate, fmtSize, relativeTime } from "./home-formatters";
import type { Walkthrough } from "./home-types";
import { HomeIcon } from "./home-icons";

const SHEET_EXIT_MS = 120;

/**
 * Survey's phone Details sheet (DocumentsLedger mobileDetailDoc, hub.css
 * .documents-mobile-detail-*, KAL-907 round 5): the row menu's Details opens
 * a card 12px from the bottom edge over a dimmed, blurred page: the name and
 * its project and size, the first page, the facts in two columns, then Open
 * file with Share and Download beside it. It fades in and out with the card
 * easing from 0.98; the scrim, Escape or Back closes it.
 */
export function PhoneDetailsSheet({
  walkthrough,
  nowMs,
  labels,
  onClose,
  onOpen,
  onShare,
  onExplain,
  onDownload,
}: {
  walkthrough: Walkthrough | null;
  nowMs: number;
  labels?: readonly string[];
  onClose: () => void;
  onOpen: (w: Walkthrough) => void;
  onShare?: (w: Walkthrough) => void;
  /** Says why Share is off (only the owner may). */
  onExplain?: (reason: string) => void;
  onDownload?: (w: Walkthrough) => void;
}) {
  const open = Boolean(walkthrough);
  const [shown, leaving] = useExitPresence(open, SHEET_EXIT_MS);
  const [last, setLast] = useState(walkthrough);
  if (walkthrough && walkthrough !== last) setLast(walkthrough);
  const w = walkthrough ?? (shown ? last : null);
  useBackLayer(open, onClose);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!w || typeof document === "undefined") return null;
  return createPortal(
    <DetailsCard w={w} leaving={leaving} nowMs={nowMs} labels={labels} onClose={onClose} onOpen={onOpen} onShare={onShare} onExplain={onExplain} onDownload={onDownload} />,
    document.body,
  );
}

function DetailsCard({ w, leaving, nowMs, labels, onClose, onOpen, onShare, onExplain, onDownload }: {
  w: Walkthrough;
  leaving: boolean;
  nowMs: number;
  labels?: readonly string[];
  onClose: () => void;
  onOpen: (w: Walkthrough) => void;
  onShare?: (w: Walkthrough) => void;
  onExplain?: (reason: string) => void;
  onDownload?: (w: Walkthrough) => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onTab = useDialogFocus(cardRef, !leaving);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);
  const size = fmtSize(w.size_bytes);
  const pages = w.stats?.pages ?? 0;
  const offReason = shareReason([w]);
  const meta = [w.project?.name || null, size || null].filter(Boolean).join(" · ") || "No details";
  const facts: Array<[string, string]> = [
    ["Project", w.project?.name || "None"],
    ["Pages", pages ? String(pages) : "—"],
    ["Size", size || "—"],
    ["Created", w.created_at ? fmtLongDate(w.created_at) : "—"],
    ["Last edited", fmtLongDate(w.updated_at) || "—"],
    ["Last opened", w.opened_at ? relativeTime(w.opened_at, nowMs) : "—"],
  ];
  if (labels?.length) facts.push(["Labels", labels.join(", ")]);

  return (
    <div
      className="home-details-scrim"
      data-leaving={leaving ? "" : undefined}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${w.name}`}
        data-testid={leaving ? undefined : "phone-details-sheet"}
        className="home-details-card"
        inert={leaving ? true : undefined}
        onKeyDown={onTab}
      >
        <div className="home-details-head">
          <div className="min-w-0">
            <h2 className="home-details-name">{w.name}</h2>
            <p className="home-details-meta">{meta}</p>
          </div>
          <button ref={closeRef} type="button" className="home-icon-btn home-details-close" aria-label="Close details" onClick={onClose}>
            <HomeIcon name="close" size={14} />
          </button>
        </div>
        <div className="home-details-page">
          <WalkthroughThumbnail walkthroughId={w.id} thumbnail={w.thumbnail} variant="fill" />
        </div>
        <dl className="home-details-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="home-details-foot">
          <button type="button" className="home-details-open" onClick={() => onOpen(w)}>Open file</button>
          {onShare ? (
            <button type="button" className="home-details-icon" aria-label="Invite people or copy link"
              aria-disabled={offReason ? true : undefined}
              onClick={() => (offReason ? onExplain?.(offReason) : onShare(w))}>
              <HomeIcon name="share" size={18} />
            </button>
          ) : null}
          {onDownload ? (
            <button type="button" className="home-details-icon" aria-label="Export original" onClick={() => onDownload(w)}>
              <HomeIcon name="download" size={18} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
