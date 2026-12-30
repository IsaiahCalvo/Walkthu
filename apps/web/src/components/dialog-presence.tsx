"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode, type Ref } from "react";
import { DIALOG_SCRIM } from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { useModalTrap } from "@/lib/dialog-focus";
import { registerModalLayer } from "@/lib/dismiss-rules";
import { useExitCopyRef } from "@/lib/exit-copy";
import { useDialogGrow } from "@/vendor/survey-viewer/src/hooks/useDialogGrow.js";

/**
 * The one dialog scrim, and the dialog shell's rules with it (Survey's
 * DialogCard and useFocusTrap): the plain dark scrim (DIALOG_SCRIM). Every dialog leaves the way it came, as Survey's DialogCard
 * does: when it leaves the page the scrim fades out and the card fades and
 * shrinks to 0.98 over --motion-dialog-exit on the ease-in curve
 * (lib/exit-copy.ts).
 *
 * While it is up:
 * - Tab stays inside it, the first control takes focus if nothing inside has
 *   it, and focus goes back to what opened it when it goes (useModalTrap).
 * - It is one layer of the dismiss stack (R5): Escape closes only the topmost
 *   popover or dialog. With `onClose`, Escape calls it (not while `busy`);
 *   without, the dialog keeps its own Escape handler.
 * - Back closes it, on a phone and in a computer's browser (Survey's
 *   backNavigation.js): `onBack`, else `onClose`, never while `busy` (the
 *   layer then stays, and the next back asks again). Without it, Back showed
 *   Home with the walkthrough's dialog still on top (KAL-1048).
 * - A card that gets taller or shorter (a message comes) glides there with its
 *   buttons (Survey's useDialogGrow). A card with a glide of its own inside
 *   says so with data-own-glide.
 */
export function DialogScrim({
  className = "",
  onBack,
  onClose,
  busy = false,
  ref,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  onBack?: () => void;
  /** What Escape (and, with no onBack, the back gesture) does. */
  onClose?: () => void;
  /** While true, neither Escape nor back closes it. */
  busy?: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  const scrim = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLElement | null>(null);
  const exitRef = useExitCopyRef<HTMLDivElement>("dialog", ref);
  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrim.current = node;
      const inside = node?.firstElementChild;
      card.current = inside instanceof HTMLElement && !inside.hasAttribute("data-own-glide") ? inside : null;
      exitRef(node);
    },
    [exitRef],
  );
  const back = useRef(onBack ?? onClose);
  const close = useRef(onClose);
  const busyRef = useRef(busy);
  // Before paint: an Escape pressed the moment a busy dialog lets go must close it.
  useLayoutEffect(() => {
    back.current = onBack ?? onClose;
    close.current = onClose;
    busyRef.current = busy;
  }, [onBack, onClose, busy]);
  useModalTrap(scrim);
  useDialogGrow(card, true);
  const ownsEscape = Boolean(onClose);
  useEffect(
    () =>
      registerModalLayer({
        contains: (target) => Boolean(scrim.current?.contains(target)),
        close: ownsEscape
          ? () => {
              if (!busyRef.current) close.current?.();
            }
          : undefined,
      }),
    [ownsEscape],
  );
  useBackLayer(Boolean(onBack ?? onClose), () => {
    if (!busyRef.current) back.current?.();
  });
  return <div {...rest} ref={setRef} data-dialog-scrim="" className={`${DIALOG_SCRIM} ${className}`.trim()} />;
}

/**
 * For a dialog whose scrim is drawn by a component this file can't reach (a
 * Home dialog, which another thread owns): a box that is not drawn
 * (display: contents) around it, so the dialog it holds still plays the
 * dialog exit when it leaves the page, and Back closes it. Mount the host with the dialog ({open && <DialogExitHost>…}).
 */
export function DialogExitHost({ onBack, children }: { onBack?: () => void; children: ReactNode }) {
  const exitRef = useExitCopyRef<HTMLDivElement>("dialog");
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  }, [onBack]);
  useBackLayer(Boolean(onBack), () => back.current?.());
  return (
    <div ref={exitRef} data-dialog-host="" style={{ display: "contents" }}>
      {children}
    </div>
  );
}
