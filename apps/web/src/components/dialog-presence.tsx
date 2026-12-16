"use client";

import { useEffect, useRef, type HTMLAttributes, type Ref } from "react";
import { DIALOG_SCRIM } from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { useExitCopyRef } from "@/lib/exit-copy";
import { usePhoneLayout } from "@/lib/phone-layout";

/**
 * The one dialog scrim: Survey's scrim under an 8px blur (DIALOG_SCRIM). Every
 * dialog leaves the way it came, as Survey's DialogCard does: when it leaves
 * the page the scrim fades out and the card fades and shrinks to 0.98 over
 * --motion-dialog-exit on the ease-in curve (lib/exit-copy.ts).
 *
 * `onBack` is what the phone's back gesture does while it is up (Survey's
 * useBackLayer on every sheet and dialog): a dialog that fills a phone
 * screen is a page to the person holding it.
 */
export function DialogScrim({
  className = "",
  onBack,
  ref,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  onBack?: () => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const exitRef = useExitCopyRef<HTMLDivElement>("dialog", ref);
  const phone = usePhoneLayout();
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  }, [onBack]);
  useBackLayer(phone && Boolean(onBack), () => back.current?.());
  return <div {...rest} ref={exitRef} data-dialog-scrim="" className={`${DIALOG_SCRIM} ${className}`.trim()} />;
}
