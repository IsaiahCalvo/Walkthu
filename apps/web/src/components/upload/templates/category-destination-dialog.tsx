"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { ValueSelect } from "@/components/ui/value-select";
import { Segment } from "../home/settings-controls-primitives";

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
  /** The phone layout: the bottom sheet. */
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
  // The chosen pick of the switch, or Close when there is none. A phone sheet
  // puts the focus on its first button itself.
  useLayoutEffect(() => {
    if (phone) return;
    const first = card.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? card.current?.querySelector("button");
    first?.focus({ preventScroll: true });
  }, [phone]);

  const fallbackTemplateId = templates[0]?.id ?? "";
  const effectiveTemplateId = selectedTemplateId || fallbackTemplateId;
  const what = count === 1 && itemName ? itemName : `${count} ${count === 1 ? "category" : "categories"}`;
  const verb = accept ? "Accept" : mode === "move" ? "Move" : "Copy";
  const titleId = "category-destination-title";

  const body = (
    <div className="grid gap-3.5">
      {accept ? null : (
        <>
          <Segment<CategoryMoveMode>
            label="Move or copy"
            fill
            disabled={pending}
            value={mode}
            onChange={setMode}
            options={[{ id: "move", label: "Move" }, { id: "copy", label: "Copy" }]}
          />
          <p className="text-[12px] leading-[1.4] text-[var(--ink-muted)]">
            {mode === "move"
              ? count === 1
                ? "Moves the category into the chosen template. It leaves this one."
                : "Moves the categories into the chosen template. They leave this one."
              : count === 1
                ? "Copies the category into the chosen template. This one keeps it."
                : "Copies the categories into the chosen template. This one keeps them."}
          </p>
        </>
      )}
      <div>
        <span className={`${DIALOG_LABEL} mb-1.5 block`}>Destination template</span>
        <ValueSelect
          label="Destination template"
          value={effectiveTemplateId}
          disabled={pending || templates.length === 0}
          placeholder="No other templates"
          onChange={onTemplateChange}
          options={templates.map((template) => ({ value: template.id, label: template.name }))}
        />
      </div>
    </div>
  );
  const buttons = (
    <>
      <button type="button" disabled={pending} onClick={onCancel} className={buttonClass("ghost")}>
        Cancel
      </button>
      <button
        type="button"
        disabled={pending || !effectiveTemplateId}
        aria-busy={pending || undefined}
        onClick={() => onConfirm(effectiveTemplateId, accept ? undefined : mode)}
        className={buttonClass("primary")}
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
      onClose={onCancel}
      busy={pending}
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
        onKeyDown={keepFocus}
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
