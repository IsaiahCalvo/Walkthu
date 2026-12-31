"use client";
import { useBackLayer } from "@/lib/back-layer";
import { useTabKeptIn } from "@/lib/dialog-focus";
import { useEffect, useRef } from "react";
import {
  CONFIRM_DIALOG_CLASS,
  CONFIRM_HEAD_CLASS,
  CONFIRM_TITLE_CLASS,
  CONFIRM_BODY_CLASS,
  CONFIRM_FOOTER_CLASS,
  CONFIRM_DELETE_BTN_CLASS,
  CONFIRM_KEEP_BTN_CLASS,
} from "./smart-delete-dialog-styles";
import { DialogCloseButton } from "../../dialog-close-button";

export type SmartDeleteDialogProps = {
  open: boolean;
  /** The Node asked about, or the first of them that has something attached. */
  nodeTitle?: string | null;
  attachedContent?: string[];
  /** What one press deletes; more than one Node or any drawing asks for the set. */
  nodeCount?: number;
  annotationCount?: number;
  /** How many of the Nodes have something attached. */
  withContentCount?: number;
  onClose: () => void;
  onConfirm: () => void;
};

function plural(count: number, one: string) {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

function inWords(things: readonly string[]) {
  return things.length < 2 ? things.join("") : `${things.slice(0, -1).join(", ")} and ${things.at(-1)}`;
}

export function SmartDeleteDialog({
  open,
  nodeTitle,
  attachedContent = [],
  nodeCount = 1,
  annotationCount = 0,
  withContentCount = 0,
  onClose,
  onConfirm,
}: SmartDeleteDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keepTab = useTabKeptIn(dialogRef);
  useBackLayer(open, onClose);
  const displayName = nodeTitle?.trim() || "Untitled node";
  const isSet = nodeCount + annotationCount > 1;
  const setName = annotationCount > 0
    ? `${plural(nodeCount, "Node")} and ${plural(annotationCount, "annotation")}`
    : plural(nodeCount, "Node");

  const title = isSet ? `Delete ${setName}?` : `Delete "${displayName}"?`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      data-testid="smart-delete-dialog"
      onKeyDown={keepTab}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={CONFIRM_DIALOG_CLASS}
    >
      <header className={CONFIRM_HEAD_CLASS}>
        <h2 className={CONFIRM_TITLE_CLASS}>{title}</h2>
        <DialogCloseButton onClick={onClose} label="Close dialog" />
      </header>
      <div className={CONFIRM_BODY_CLASS}>
        {isSet ? (
          <p>
            {nodeCount === 1
              ? "The Node has"
              : withContentCount === 1 ? "1 of the Nodes has" : `${withContentCount} of the Nodes have`} notes, media or
            audio attached.
          </p>
        ) : attachedContent.length > 0 ? (
          <p>
            This Node has {inWords(attachedContent)} attached to it.
          </p>
        ) : null}
      </div>
      <footer className={CONFIRM_FOOTER_CLASS}>
        <button
          type="button"
          onClick={onClose}
          className={CONFIRM_KEEP_BTN_CLASS}
        >
          {isSet ? "Keep all" : "Keep Node"}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={CONFIRM_DELETE_BTN_CLASS}
          data-testid="smart-delete-confirm"
        >
          {isSet ? "Delete all" : "Delete Node"}
        </button>
      </footer>
    </dialog>
  );
}
