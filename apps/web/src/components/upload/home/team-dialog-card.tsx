"use client";

import { useId, type ReactNode } from "react";
import { DIALOG_CARD } from "@/components/dialog-look";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DialogScrim } from "@/components/dialog-presence";

/** The card both of Survey's team boxes share: an accent bar, a small label
 * over the project's name, then what sits at the right of the head. */
export function TeamDialogCard({ label, name, width, layer, busy = false, close = false, aside, onClose, testId, children }: {
  label: string;
  name: string;
  width: number;
  layer: "z-[120]" | "z-[130]";
  busy?: boolean;
  /** Show the round close button in the head. */
  close?: boolean;
  aside?: ReactNode;
  onClose: () => void;
  testId: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <DialogScrim
      onClose={onClose}
      busy={busy}
      className={layer}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget || busy) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        className={`${DIALOG_CARD} flex max-h-[min(84vh,calc(100dvh-32px))] flex-col`}
        style={{ maxWidth: width }}
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--rule)] px-[18px] pb-[14px] pt-4">
          <span aria-hidden="true" className="h-[30px] w-[3px] flex-none rounded-[2px] bg-[var(--accent)]" />
          <div id={titleId} className="min-w-0 flex-1 leading-[1.4]">
            <p className="text-[11px] font-semibold text-[var(--ink-muted)]">{label}</p>
            <h2 className="mt-1 truncate text-[17px] font-bold tracking-[-0.015em]">{name}</h2>
          </div>
          {aside}
          {close ? <DialogCloseButton onClick={onClose} disabled={busy} touchTarget /> : null}
        </div>
        {children}
      </div>
    </DialogScrim>
  );
}
