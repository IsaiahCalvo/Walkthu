"use client";
import { useEffect, useRef, useState, useTransition, type Dispatch } from "react";
import {
  POPUP_HEAD_CLASS,
  POPUP_TITLE_INPUT_CLASS,
  POPUP_HEAD_BTN_CLASS,
  POPUP_DRAFT_INDICATOR_CLASS,
} from "./popup-styles";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import { updateNodeAction } from "@/app/actions";
import type { PinLayerAction } from "./pin-state";

export type PopupHeaderProps = {
  walkthroughId: string;
  nodeId: string;
  initialTitle: string;
  freshFocus: boolean; // D-04: select-all on freshly-placed pin
  dispatch: Dispatch<PinLayerAction>;
};

export function PopupHeader({
  walkthroughId,
  nodeId,
  initialTitle,
  freshFocus,
  dispatch,
}: PopupHeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const titleKey = draftKey.node(walkthroughId, nodeId, "title");

  // React-19 idiomatic prop sync (inline-title.tsx pattern).
  const [lastSeenInitial, setLastSeenInitial] = useState(initialTitle);
  const [name, setName] = useState(() => {
    const draft = readDraft(titleKey);
    return draft ?? initialTitle;
  });
  const [showDraftIndicator, setShowDraftIndicator] = useState(() => readDraft(titleKey) !== null);
  const [pending, startTransition] = useTransition();

  if (initialTitle !== lastSeenInitial) {
    setLastSeenInitial(initialTitle);
    setName(initialTitle);
  }

  // Hide the "unsaved draft restored" indicator after 3s (D-38 / UI-SPEC).
  // useEffect runs once when showDraftIndicator becomes true; cleanup cancels the timer.
  useEffect(() => {
    if (!showDraftIndicator) return;
    const t = setTimeout(() => setShowDraftIndicator(false), 3000);
    return () => clearTimeout(t);
  }, [showDraftIndicator]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value;
    setName(v);
    writeDraft(titleKey, v);
  }

  function handleBlur() {
    const trimmed = name.trim();
    if (trimmed === initialTitle.trim()) {
      // No change — clear the draft (it equals the saved value).
      clearDraft(titleKey);
      return;
    }
    if (trimmed.length === 0) {
      // Don't save empty title — revert and clear.
      setName(initialTitle);
      clearDraft(titleKey);
      return;
    }

    startTransition(async () => {
      const result = await updateNodeAction({ nodeId, title: trimmed });
      if (result.ok) {
        clearDraft(titleKey);
        window.dispatchEvent(
          new CustomEvent("walkthrough.node.updated", {
            detail: { walkthroughId, nodeId, fields: { title: trimmed } },
          }),
        );
      } else {
        // Server rejection — revert to last seen initial; keep draft so the user can retry.
        setName(initialTitle);
      }
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      (e.currentTarget as HTMLInputElement).blur();
    } else if (e.key === "Escape") {
      setName(initialTitle);
      clearDraft(titleKey);
      (e.currentTarget as HTMLInputElement).blur();
    }
  }

  return (
    <>
      <header className={POPUP_HEAD_CLASS}>
        <input
          ref={inputRef}
          data-testid="popup-title"
          value={name}
          onChange={handleChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          placeholder="Untitled node"
          autoFocus={freshFocus}
          onFocus={(e) => {
            if (freshFocus) e.currentTarget.select();
          }}
          disabled={pending}
          aria-label="Pin title"
          className={POPUP_TITLE_INPUT_CLASS}
        />
        <button
          type="button"
          aria-label="Expand to sidebar"
          title="Expand to sidebar"
          onClick={() => {
            console.log("[popup:expand-to-sidebar]", { nodeId });
            dispatch({ type: "POPUP_CLOSED", pinId: nodeId });
            dispatch({ type: "SIDEBAR_OPENED", pinId: nodeId });
          }}
          className={POPUP_HEAD_BTN_CLASS}
        >
          {/* 03.5-09 polish: replaced ⤢ glyph (unicode rendered with line
              overshooting arrowheads on Windows) with a panel-right-open
              SVG matching the toolbar's 1.5px-stroke / round-cap aesthetic. */}
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
            <rect
              x="3"
              y="4"
              width="18"
              height="16"
              rx="2"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
            <path
              d="M14 4v16"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
            />
            <path
              d="m17 9 3 3-3 3"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button
          type="button"
          aria-label="Close popup"
          title="Close"
          onClick={() => dispatch({ type: "POPUP_CLOSED", pinId: nodeId })}
          className={POPUP_HEAD_BTN_CLASS}
        >
          {/* 03.5-09 polish: matched-style × glyph swapped for stroke SVG. */}
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
            <path
              d="M6 6l12 12M6 18 18 6"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>
      {showDraftIndicator && (
        <div className={POPUP_DRAFT_INDICATOR_CLASS}>unsaved draft restored</div>
      )}
    </>
  );
}
