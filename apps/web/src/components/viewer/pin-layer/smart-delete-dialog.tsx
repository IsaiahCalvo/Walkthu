"use client";
import { useEffect, useRef, useTransition } from "react";
import {
  CONFIRM_DIALOG_CLASS,
  CONFIRM_HEAD_CLASS,
  CONFIRM_TITLE_CLASS,
  CONFIRM_CLOSE_BTN_CLASS,
  CONFIRM_BODY_CLASS,
  CONFIRM_FOOTER_CLASS,
  CONFIRM_DELETE_BTN_CLASS,
  CONFIRM_KEEP_BTN_CLASS,
} from "./smart-delete-dialog-styles";
import { deleteNodeAction } from "@/app/actions";

export type SmartDeleteDialogProps = {
  open: boolean;
  nodeId: string | null;
  nodeTitle?: string | null;
  attachedContent?: string[];
  onClose: () => void;          // called on Keep pin / Escape / × / after successful delete
  onDeleted?: (nodeId: string) => void;
};

const TITLE_COPY = "Are you sure you want to delete";
const KEEP_COPY = "Keep pin";
const DELETE_COPY = "Delete pin";

export function SmartDeleteDialog({
  open,
  nodeId,
  nodeTitle,
  attachedContent = [],
  onClose,
  onDeleted,
}: SmartDeleteDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const displayName = nodeTitle?.trim() || "Untitled node";

  // showModal/close lifecycle (matches share-modal.tsx pattern).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  function handleConfirm() {
    if (!nodeId) return;
    startTransition(async () => {
      const result = await deleteNodeAction({ nodeId });
      if (result.ok) {
        onDeleted?.(nodeId);
        window.dispatchEvent(
          new CustomEvent("walkthrough.node.deleted", { detail: { nodeId } })
        );
      }
      // On failure: leave dialog open; user can retry or cancel.
    });
  }

  return (
    <dialog
      ref={dialogRef}
      data-testid="smart-delete-dialog"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }} // Escape → cancel ("Keep pin")
      // NO onClick → no backdrop-click close. Per UI-SPEC: destructive confirmations require explicit action.
      className={CONFIRM_DIALOG_CLASS}
    >
      <header className={CONFIRM_HEAD_CLASS}>
        <h2 className={CONFIRM_TITLE_CLASS}>{TITLE_COPY}</h2>
        <button
          type="button"
          aria-label="Close dialog"
          title="Close"
          onClick={onClose}
          className={CONFIRM_CLOSE_BTN_CLASS}
        >
          ×
        </button>
      </header>
      <div className={CONFIRM_BODY_CLASS}>
        <p className="font-semibold">&quot;{displayName}&quot;?</p>
        {attachedContent.length > 0 ? (
          <p className="mt-2">
            This node has {attachedContent.join(", ")} attached to it.
          </p>
        ) : null}
      </div>
      <footer className={CONFIRM_FOOTER_CLASS}>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className={CONFIRM_KEEP_BTN_CLASS}
        >
          {KEEP_COPY}
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={pending}
          className={CONFIRM_DELETE_BTN_CLASS}
          data-testid="smart-delete-confirm"
        >
          {DELETE_COPY}
        </button>
      </footer>
    </dialog>
  );
}
