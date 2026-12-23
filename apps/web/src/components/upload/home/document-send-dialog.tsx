"use client";

import { useEffect, useRef } from "react";
import { DIALOG_HEAD, DIALOG_NATIVE, DIALOG_TITLE } from "@/components/dialog-look";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { useDialogFocus } from "@/lib/dialog-focus";
import { SendToPlotMenuItem } from "@/components/viewer/send-to-plot-menu-item";
import type { Walkthrough } from "./home-types";

export function DocumentSendDialog({ document, app, onClose }: {
  document: Walkthrough;
  app: "survey" | "plot";
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const keepFocus = useDialogFocus(ref);
  const pressedBackdrop = useRef(false);
  useEffect(() => {
    const node = ref.current;
    node?.showModal?.();
    return () => { if (node?.open) node.close(); };
  }, []);

  return <dialog ref={ref} className={`${DIALOG_NATIVE} w-[400px]`} aria-labelledby="send-document-title"
    onKeyDown={keepFocus}
    // A click on the dim closes it, as every other dialog (#1082).
    onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
    onClick={(event) => {
      const backdrop = pressedBackdrop.current && event.target === event.currentTarget;
      pressedBackdrop.current = false;
      if (backdrop) onClose();
    }}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className={DIALOG_HEAD}>
      <h2 id="send-document-title" className={DIALOG_TITLE}>Send {document.name}</h2>
      <DialogCloseButton onClick={onClose} />
    </div>
    <div className="px-3 pb-3">
      <SendToPlotMenuItem walkthroughId={document.id} title={document.name} initialTarget={app} onDone={onClose} />
    </div>
  </dialog>;
}
