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
import { deleteNodeKeepingOffline } from "./node-change-outbox";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";

export type SmartDeleteDialogProps = {
  open: boolean;
  /** Lets a delete made offline wait on this device (KAL-688). */
  walkthroughId?: string;
  nodeId: string | null;
  nodeTitle?: string | null;
  attachedContent?: string[];
  onClose: () => void;
  onDeleted?: (nodeId: string) => void;
  /** Fires once the server confirms the delete (records the undo step). */
  onDeleteConfirmed?: (nodeId: string) => void;
};

const TITLE_COPY = "Are you sure you want to delete";
const KEEP_COPY = "Keep Node";
const DELETE_COPY = "Delete Node";

export function SmartDeleteDialog({
  open,
  walkthroughId,
  nodeId,
  nodeTitle,
  attachedContent = [],
  onClose,
  onDeleted,
  onDeleteConfirmed,
}: SmartDeleteDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [, startTransition] = useTransition();
  const displayName = nodeTitle?.trim() || "Untitled node";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  function handleConfirm() {
    if (!nodeId) return;
    onDeleted?.(nodeId);
    startTransition(async () => {
      const result = await deleteNodeKeepingOffline(walkthroughId, nodeId);
      if (result.ok) {
        dispatchWalkthroughEvent("walkthrough.node.deleted", { nodeId });
        onDeleteConfirmed?.(nodeId);
      } else {
        console.warn("[smart-delete] delete failed", {
          nodeId,
          reason: result.reason,
        });
      }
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
      }}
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
          &times;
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
          className={CONFIRM_KEEP_BTN_CLASS}
        >
          {KEEP_COPY}
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className={CONFIRM_DELETE_BTN_CLASS}
          data-testid="smart-delete-confirm"
        >
          {DELETE_COPY}
        </button>
      </footer>
    </dialog>
  );
}
