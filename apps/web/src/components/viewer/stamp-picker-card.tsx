"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { saveCustomStampsAction } from "@/app/actions/account-actions";
import { CloseIcon } from "@/components/ui/action-icons";
import { viewerBounds } from "@/lib/keep-on-screen";
import { usePhoneLayout } from "@/lib/phone-layout";
import { STAMP_BOX_PT, STAMP_FONT_PX, stampLayout } from "@/lib/stamp-layout";
import { MAX_CUSTOM_STAMPS, MAX_STAMP_LENGTH, normalizeCustomStamps } from "@/lib/user-preferences";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import {
  REVIEW_STAMP_PRESETS,
  STAMP_COLOR,
  STAMP_PRESETS,
  requestPlaceStamp,
  setCustomStamps,
  setPickedStamp,
  useCustomStamps,
  usePickedStamp,
} from "./stroke-layer/stamp-tool";
import { useIsDeviceFile } from "./viewer-mode";
import "./stamp-picker-card.css";

// Walkthru's own words, less the two Survey's list already has.
const SITE_STAMPS = STAMP_PRESETS.filter((text) => !(REVIEW_STAMP_PRESETS as readonly string[]).includes(text));

/** A stamp drawn as it lands on the page. */
function StampDrawing({ text }: { text: string }) {
  const { width, height } = STAMP_BOX_PT;
  const { lines, fontSize, lineStep, border } = stampLayout(text, width, height, STAMP_FONT_PX);
  const first = height / 2 - ((lines.length - 1) * lineStep) / 2;
  return (
    <svg className="stamp-card__stamp" viewBox={`-2 -2 ${width + 4} ${height + 4}`} aria-hidden="true">
      <rect width={width} height={height} fill="none" stroke={STAMP_COLOR} strokeWidth={border} />
      {lines.map((line, index) => (
        <text
          key={line}
          x={width / 2}
          y={first + index * lineStep}
          fill={STAMP_COLOR}
          fontSize={fontSize}
          fontFamily="Helvetica"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {line}
        </text>
      ))}
    </svg>
  );
}

/**
 * Survey's Stamp card (StampPickerCard.jsx): it floats at the top right of the
 * page while the Stamp tool is on. With a mouse, a tile stays picked and each
 * click on the page drops that stamp. A finger only pans, so a tap on a tile
 * drops the stamp mid-page and closes the card.
 */
export function StampPickerCard({ walkthroughId, onClose }: { walkthroughId: string | null; onClose: () => void }) {
  const picked = usePickedStamp();
  const custom = useCustomStamps();
  const deviceFile = useIsDeviceFile();
  const phone = usePhoneLayout();
  const [frame, setFrame] = useState<{ top: number; right: number } | null>(null);
  const [draft, setDraft] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const pointerType = useRef("mouse");
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const place = () => {
      const bounds = viewerBounds();
      setFrame((last) => {
        const next = { top: bounds.top + 10, right: Math.max(10, window.innerWidth - bounds.right + 10) };
        return last && last.top === next.top && last.right === next.right ? last : next;
      });
    };
    place();
    const viewport = document.querySelector('[data-testid="viewer-viewport"]');
    const observer = viewport && typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    if (viewport) observer?.observe(viewport);
    window.addEventListener("resize", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);

  useEffect(() => () => setPickedStamp(null), []);

  // Escape lets go of the picked stamp first, then closes the card.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      if (picked) setPickedStamp(null);
      else onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [picked]);

  // The list shows at once; the account save follows and is undone if it fails.
  const saveWords = (next: string[]) => {
    const before = [...custom];
    setCustomStamps(next);
    setSaveError(null);
    // With no account the words last until this tab closes.
    if (deviceFile) return;
    void saveCustomStampsAction(next)
      .catch(() => ({ ok: false as const, reason: "Connection interrupted." }))
      .then((result) => {
        if (result.ok) {
          dispatchWalkthroughEvent("walkthrough.preferences.updated", { preferences: result.preferences });
        } else {
          setCustomStamps(before);
          setSaveError("Couldn’t save your stamps. Try again.");
        }
      });
  };
  const addWord = () => {
    const word = draft.replace(/\s+/g, " ").trim();
    if (!word) return;
    const next = normalizeCustomStamps([...custom, word]);
    setDraft("");
    if (!phone) setPickedStamp(word);
    if (next.length !== custom.length) saveWords(next);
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
      }}
      onClick={() => pick(text)}
    >
      <StampDrawing text={text} />
    </button>
  );
  const full = custom.length >= MAX_CUSTOM_STAMPS;

  if (!frame || typeof document === "undefined") return null;
  return createPortal(
    <section className="stamp-card" data-testid="stamp-picker-card" aria-label="Stamp" style={{ ...frame, "--stamp-card-top": `${frame.top}px` } as CSSProperties}>
      <header className="stamp-card__head">
        <div className="stamp-card__title">Stamp</div>
        <button type="button" className="stamp-card__close" aria-label="Close" data-tip="Close" data-tip-side="below" onClick={onClose}>
          <CloseIcon size={16} />
        </button>
      </header>
      <div className="stamp-card__body">
        <div className="stamp-card__group">Preset</div>
        <div className="stamp-card__grid" role="listbox" aria-label="Preset stamps">
          {REVIEW_STAMP_PRESETS.map(tile)}
        </div>
        <div className="stamp-card__group">Site</div>
        <div className="stamp-card__grid" role="listbox" aria-label="Site stamps">
          {SITE_STAMPS.map(tile)}
        </div>
        <div className="stamp-card__group">Your stamps</div>
        {custom.length > 0 ? (
          <div className="stamp-card__grid" role="listbox" aria-label="Your stamps">
            {custom.map((text) => (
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
                    saveWords(custom.filter((word) => word !== text));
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
            placeholder={full ? "20 stamps is the most" : "New stamp"}
            value={draft}
            maxLength={MAX_STAMP_LENGTH}
            disabled={full}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" disabled={full || !draft.trim()}>
            Add
          </button>
        </form>
        {saveError ? (
          <div role="status" className="stamp-card__error">
            {saveError}
          </div>
        ) : null}
      </div>
    </section>,
    document.body,
  );
}
