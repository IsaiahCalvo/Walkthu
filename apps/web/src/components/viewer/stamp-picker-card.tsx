"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "@/components/ui/action-icons";
import { viewerBounds } from "@/lib/keep-on-screen";
import { usePhoneLayout } from "@/lib/phone-layout";
import { watchRightCardFrame } from "@/lib/right-card-frame";
import { MAX_STAMP_LENGTH } from "@/lib/user-preferences";
import { hasAnyPageSelection } from "@/vendor/survey-viewer/src/utils/pageSelectionPresence.js";
import { useOwnStamps } from "./own-stamps";
import { watchStampDrag } from "./stroke-layer/held-mark";
import { StampDrawing } from "./stroke-layer/stamp-drawing";
import {
  REVIEW_STAMP_PRESETS,
  STAMP_PRESETS,
  closeStampPick,
  requestPlaceStamp,
  setPickedStamp,
  usePickedStamp,
} from "./stroke-layer/stamp-tool";
import { leavingProps } from "./use-exit-presence";
import "./stamp-picker-card.css";

// Walkthru's own words, less the two Survey's list already has.
export const SITE_STAMPS = STAMP_PRESETS.filter((text) => !(REVIEW_STAMP_PRESETS as readonly string[]).includes(text));

/**
 * Survey's Stamp card (StampPickerCard.jsx): it floats at the top right of the
 * page while the Stamp tool is on. With a mouse, a tile stays picked and each
 * click on the page drops that stamp. A finger only pans, so a tap on a tile
 * drops the stamp mid-page and closes the card.
 */
export function StampPickerCard({
  walkthroughId,
  belowRow = false,
  leaving = false,
  onClose,
}: {
  walkthroughId: string | null;
  /** The tool options row lies over the top of the page: stand clear of it. */
  belowRow?: boolean;
  /** Closed, and gliding out as Survey's does. */
  leaving?: boolean;
  onClose: () => void;
}) {
  const picked = usePickedStamp();
  const own = useOwnStamps();
  const phone = usePhoneLayout();
  const [frame, setFrame] = useState<{ top: number; right: number } | null>(null);
  const [draft, setDraft] = useState("");
  const pointerType = useRef("mouse");
  const press = useRef({ dragging: false });
  const cardRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    // The card glides down for the tool row by itself (belowRow).
    return watchRightCardFrame(({ top, right }) => setFrame({ top, right }), {
      phone,
      bounds: () => viewerBounds(null, { underToolRow: false }),
      card: () => cardRef.current,
    });
  }, [phone]);

  useEffect(() => {
    if (!leaving) return closeStampPick;
  }, [leaving]);

  // Escape first lets go of the picked stamp and the page's pick (their own
  // handlers in the stroke layer), then closes the card.
  useEffect(() => {
    if (leaving) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (picked || hasAnyPageSelection()) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [leaving, picked]);

  const addWord = () => {
    const word = own.add(draft);
    if (!word) return;
    setDraft("");
    if (!phone) setPickedStamp(word);
  };
  const pick = (text: string) => {
    if (phone || pointerType.current === "touch") {
      if (walkthroughId) requestPlaceStamp({ walkthroughId, text });
      onClose();
      return;
    }
    setPickedStamp(picked === text ? null : text);
  };
  const tile = (text: string) => (
    <button
      key={text}
      type="button"
      role="option"
      aria-selected={picked === text}
      aria-label={text}
      className="stamp-card__tile"
      data-stamp-preset={text}
      data-plain-states=""
      data-tip={text}
      data-tip-side="below"
      onPointerDown={(event) => {
        pointerType.current = event.pointerType || "mouse";
        press.current = watchStampDrag(event, text);
      }}
      onClick={() => {
        if (!press.current.dragging) pick(text);
      }}
    >
      <StampDrawing text={text} className="stamp-card__stamp" pad={2} />
    </button>
  );

  if (!frame || typeof document === "undefined") return null;
  return createPortal(
    <section ref={cardRef} className="stamp-card" data-testid={leaving ? undefined : "stamp-picker-card"} {...leavingProps(leaving)} aria-label="Stamp" data-below-row={belowRow || undefined} style={{ ...frame, "--stamp-card-top": `${frame.top}px` } as CSSProperties}>
      <header className="stamp-card__head">
        <div className="stamp-card__title">Stamp</div>
        <button type="button" className="stamp-card__close" aria-label="Close" data-tip="Close" data-tip-side="below" onClick={onClose}>
          <CloseIcon size={16} />
        </button>
      </header>
      <div className="stamp-card__body">
        <div className="stamp-card__group">Drawing</div>
        <div className="stamp-card__grid" role="listbox" aria-label="Preset stamps">
          {REVIEW_STAMP_PRESETS.map(tile)}
        </div>
        <div className="stamp-card__group">Site</div>
        <div className="stamp-card__grid" role="listbox" aria-label="Site stamps">
          {SITE_STAMPS.map(tile)}
        </div>
        <div className="stamp-card__group">Your stamps</div>
        {own.words.length > 0 ? (
          <div className="stamp-card__grid" role="listbox" aria-label="Your stamps">
            {own.words.map((text) => (
              <div key={text} className="stamp-card__own">
                {tile(text)}
                <button
                  type="button"
                  className="stamp-card__remove"
                  aria-label={`Remove stamp ${text}`}
                  data-tip="Remove"
                  data-tip-side="below"
                  onClick={() => {
                    if (picked === text) setPickedStamp(null);
                    own.remove(text);
                  }}
                >
                  <CloseIcon size={9} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <form
          className="stamp-card__form"
          onSubmit={(event) => {
            event.preventDefault();
            addWord();
          }}
        >
          <input
            aria-label="New stamp words"
            placeholder={own.full ? "20 stamps is the most" : "New stamp"}
            value={draft}
            maxLength={MAX_STAMP_LENGTH}
            disabled={own.full}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" disabled={own.full || !draft.trim()}>
            Add
          </button>
        </form>
        {own.problem ? (
          <div role="status" className="stamp-card__error">
            {own.problem}
          </div>
        ) : null}
      </div>
    </section>,
    document.body,
  );
}
