"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { PhoneSheet } from "@/components/phone-sheet";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_LABEL,
  DIALOG_TITLE,
  buttonClass,
} from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { useBackLayer } from "@/lib/back-layer";
import { useDialogFocus } from "@/lib/dialog-focus";
import type { TemplateRecord } from "@/lib/walkthroughs";
import { PICK_OFF, PICK_ON, SELECT_FIELD } from "../home/home-control-classes";

export type CategoryMoveMode = "move" | "copy";

/**
 * Where Categories go: Survey's MoveCopyModal (home/BulkModals.jsx). A Move /
 * Copy switch at the top (each of Select's Move and Copy opens it already set
 * to its own), a line saying what that does, and the template to send them to.
 * Accepting a shared Category uses the same card with no switch. Tab stays
 * inside, Escape or the scrim closes it, and focus goes back to what opened it.
 *
 * On a phone it is the suite's bottom sheet instead (as Home's Move or copy
 * to a project, and Survey's phone): it stands on the keyboard and scrolls its
 * own body under pinned buttons, so Move is in reach upright, sideways and
 * with the keyboard up (KAL-931 P1).
 */
export function CategoryDestinationDialog({
  mode: initialMode,
  count,
  itemName,
  templates,
  selectedTemplateId,
  pending,
  phone = false,
  onTemplateChange,
  onCancel,
  onConfirm,
}: {
  mode: CategoryMoveMode | "accept";
  count: number;
  /** One Category's name, shown in place of "1 category". */
  itemName?: string;
  templates: TemplateRecord[];
  selectedTemplateId: string;
  pending: boolean;
  /** The phone layout: a 16px pick list, so iOS doesn't zoom into it. */
  phone?: boolean;
  onTemplateChange: (templateId: string) => void;
  onCancel: () => void;
  onConfirm: (templateId: string, mode?: CategoryMoveMode) => void;
}) {
  const accept = initialMode === "accept";
  // Back closes it, as Cancel does (KAL-931), but not while it is working.
  // The phone sheet keeps its own Back layer.
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  const cancelUnlessPending = () => {
    if (!pendingRef.current) onCancel();
  };
  useBackLayer(!phone, cancelUnlessPending);
  const [mode, setMode] = useState<CategoryMoveMode>(initialMode === "copy" ? "copy" : "move");
  const card = useRef<HTMLDivElement>(null);
  const keepFocus = useDialogFocus(card);
  const firstFocus = useRef<HTMLButtonElement | HTMLSelectElement | null>(null);
  // A phone sheet puts the focus on its first button itself: never on the
  // pick list, which would throw up the picker.
  useLayoutEffect(() => {
    if (!phone) firstFocus.current?.focus({ preventScroll: true });
  }, [phone]);

  const fallbackTemplateId = templates[0]?.id ?? "";
  const effectiveTemplateId = selectedTemplateId || fallbackTemplateId;
  const what = count === 1 && itemName ? itemName : `${count} ${count === 1 ? "category" : "categories"}`;
  const verb = accept ? "Accept" : mode === "move" ? "Move" : "Copy";
  const titleId = "category-destination-title";

  const onSwitchKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const next: CategoryMoveMode = mode === "move" ? "copy" : "move";
    setMode(next);
    // The switch's own group: the desktop card or the phone sheet alike.
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-mode="${next}"]`)?.focus();
  };

  const body = (
    <div className="grid gap-3.5">
      {accept ? null : (
        <>
          <div
            role="radiogroup"
            aria-label="Move or copy"
            className="flex overflow-hidden rounded-[6px] border border-[var(--rule-strong)] bg-[var(--paper-deep)]"
          >
            {(["move", "copy"] as const).map((value) => (
              <button
                key={value}
                ref={value === mode ? (node) => { firstFocus.current = node; } : undefined}
                type="button"
                role="radio"
                aria-checked={mode === value}
                tabIndex={mode === value ? 0 : -1}
                data-mode={value}
                disabled={pending}
                onClick={() => setMode(value)}
                onKeyDown={onSwitchKey}
                className={`flex-1 px-2.5 text-[12px] disabled:cursor-not-allowed [&+&]:border-l [&+&]:border-[var(--rule-strong)] ${
                  phone ? "min-h-11" : "h-7"
                } ${mode === value ? `${PICK_ON} font-semibold` : PICK_OFF}`}
              >
                {value === "move" ? "Move" : "Copy"}
              </button>
            ))}
          </div>
          <p className="text-[12px] leading-[1.4] text-[var(--ink-muted)]">
            {mode === "move"
              ? "Moves the categories into the chosen template; they leave this one."
              : "Copies the categories into the chosen template; this one keeps them."}
          </p>
        </>
      )}
      <label className="block">
        <span className={DIALOG_LABEL}>Destination template</span>
        <select
          ref={accept ? (node) => { firstFocus.current = node; } : undefined}
          value={effectiveTemplateId}
          disabled={pending || templates.length === 0}
          onChange={(event) => onTemplateChange(event.target.value)}
          className={`mt-1.5 w-full rounded-[6px] bg-[var(--paper)] px-2 text-[var(--ink)] ${SELECT_FIELD} ${
            phone ? "min-h-11 text-[16px]" : "h-8 text-[13px]"
          }`}
        >
          {templates.length === 0 ? (
            <option value="">No other templates</option>
          ) : (
            templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))
          )}
        </select>
      </label>
    </div>
  );
  const buttons = (
    <>
      <button type="button" disabled={pending} onClick={onCancel} className={buttonClass("ghost", "md")}>
        Cancel
      </button>
      <button
        type="button"
        disabled={pending || !effectiveTemplateId}
        aria-busy={pending || undefined}
        onClick={() => onConfirm(effectiveTemplateId, accept ? undefined : mode)}
        className={buttonClass("primary", "md")}
      >
        {pending ? `${verb === "Copy" ? "Copying" : verb === "Move" ? "Moving" : "Accepting"}…` : verb}
      </button>
    </>
  );

  if (phone) {
    return (
      <PhoneSheet
        open
        onClose={cancelUnlessPending}
        label={accept ? "Accept category" : "Move or copy"}
        title={what}
        subtitle={accept ? "Accept category" : "Move or copy"}
        testId="category-destination-dialog"
        footer={buttons}
      >
        {body}
      </PhoneSheet>
    );
  }

  return (
    <DialogScrim
      onBack={() => {
        if (!pending) onCancel();
      }}
      className="z-50"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !pending) onCancel();
      }}
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="category-destination-dialog"
        className={`${DIALOG_CARD} max-w-[420px]`}
        onKeyDown={(event) => {
          keepFocus(event);
          if (event.key === "Escape" && !event.defaultPrevented && !pending) {
            event.preventDefault();
            onCancel();
          }
        }}
      >
        <div className={`${DIALOG_HEAD} border-b border-[var(--rule)]`}>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
              {accept ? "Accept category" : "Move or copy"}
            </p>
            <h2 id={titleId} className={`${DIALOG_TITLE} mt-1 [overflow-wrap:anywhere]`}>
              {what}
            </h2>
          </div>
          <DialogCloseButton onClick={onCancel} />
        </div>
        <div className={`${DIALOG_BODY} pt-4`}>{body}</div>
        <div className={DIALOG_FOOT}>{buttons}</div>
      </div>
    </DialogScrim>
  );
}
