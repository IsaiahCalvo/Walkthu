"use client";

import type { ReactNode } from "react";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { fmtDuration, fmtFileType, fmtUpdated } from "./home-formatters";
import { buttonClass, LABEL } from "./home-control-classes";
import type { Walkthrough } from "./home-types";
import { walkthroughStatusDot, walkthroughStatusLabel } from "./walkthrough-status";

const ICON_BUTTON =
  "inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11";

/**
 * Survey's Preview pane (DocumentsLedger): the picked document's name, a
 * short line about it, its plan at its true shape, its facts, and Open. It
 * sits beside the list on a desktop and never on a phone, where a tap opens.
 */
export function WalkthroughPreviewPane({
  walkthrough: w,
  updatedAtReferenceTimeMs,
  onClose,
  onOpen,
  onOpenMenu,
}: {
  walkthrough: Walkthrough;
  updatedAtReferenceTimeMs: number;
  onClose: () => void;
  onOpen: () => void;
  /** The same ⋯ menu as the row's. */
  onOpenMenu?: (at: { x: number; y: number; touch: boolean }) => void;
}) {
  const floors = w.stats?.floors ?? 0;
  const fileType = fmtFileType(w.stats?.fileFormat);
  const meta = [
    fileType === "—" ? null : fileType,
    `${floors} ${floors === 1 ? "plan" : "plans"}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const audio = fmtDuration(w.stats?.audioMs ?? 0);

  return (
    <aside
      aria-label="Preview"
      data-testid="walkthrough-preview"
      className="flex h-full min-h-0 flex-col overflow-y-auto border-l p-[18px] max-md:hidden"
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="flex shrink-0 items-center justify-between">
        <span className={LABEL}>Preview</span>
        <button type="button" onClick={onClose} aria-label="Close preview" className={ICON_BUTTON}>
          <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
      <h2
        className="mt-2.5 shrink-0 truncate text-[15px] font-bold leading-[1.3]"
        style={{ color: "var(--ink)" }}
      >
        {w.name}
      </h2>
      <p className="mt-1 shrink-0 truncate text-[12px] leading-[1.4]" style={{ color: "var(--ink-muted)" }}>
        {meta}
      </p>
      {/* The plan at its own shape, full width and at most 360px tall; a
          tall page shrinks inside its paper rather than run on. */}
      <div
        className="mt-3.5 max-h-[360px] shrink-0 overflow-hidden rounded-[6px] border [&>*]:max-h-[358px]"
        style={{ borderColor: "var(--rule)" }}
      >
        <WalkthroughThumbnail key={w.id} walkthroughId={w.id} thumbnail={w.thumbnail} />
      </div>
      <dl className="mt-3.5 grid shrink-0 grid-cols-2 gap-x-3 gap-y-2.5">
        <Fact label="Status">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: walkthroughStatusDot(w.status) }}
            />
            {walkthroughStatusLabel(w.status)}
          </span>
        </Fact>
        <Fact label="Last edited">{fmtUpdated(w.updated_at, updatedAtReferenceTimeMs)}</Fact>
        <Fact label="Nodes">{w.stats?.nodes ?? 0}</Fact>
        <Fact label="Photos">{w.stats?.photos ?? 0}</Fact>
        <Fact label="Audio">{audio === "—" ? "None" : audio}</Fact>
        {w.address ? <Fact label="Address" wide>{w.address}</Fact> : null}
      </dl>
      {/* Soaks up spare height so Open stays at the foot, as in Survey. */}
      <div className="min-h-0 flex-1" />
      <div className="mt-3.5 flex shrink-0 gap-2">
        <button
          type="button"
          data-testid="walkthrough-preview-open"
          onClick={onOpen}
          className={`${buttonClass("primary", "md")} flex-1`}
        >
          Open
        </button>
        {onOpenMenu ? (
          <button
            type="button"
            aria-label="More actions"
            aria-haspopup="menu"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              onOpenMenu({ x: rect.right - 180, y: rect.top - 4, touch: false });
            }}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--edge)] text-[var(--ink)] [&_svg]:h-[13px] [&_svg]:w-[13px] pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
              <circle cx="3.5" cy="8" r="1.4" />
              <circle cx="8" cy="8" r="1.4" />
              <circle cx="12.5" cy="8" r="1.4" />
            </svg>
          </button>
        ) : null}
      </div>
      {/* Mouse only: a finger opens with a tap. */}
      <p
        className="mt-2 shrink-0 text-center text-[11px] pointer-coarse:hidden"
        style={{ color: "var(--ink-muted)" }}
      >
        Double-click a row to open it
      </p>
    </aside>
  );
}

function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-2" : ""}`}>
      <dt className={LABEL}>{label}</dt>
      <dd className="mt-[3px] truncate text-[12px] tabular-nums" style={{ color: "var(--ink-soft)" }}>
        {children}
      </dd>
    </div>
  );
}
