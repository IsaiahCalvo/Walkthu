"use client";
import { useEffect, useRef, useState, useTransition, type Dispatch } from "react";
import {
  POPUP_HEAD_CLASS,
  POPUP_TITLE_INPUT_CLASS,
  POPUP_HEAD_BTN_CLASS,
  POPUP_DRAFT_INDICATOR_CLASS,
} from "./popup-styles";
import {
  clearDraft,
  draftKey,
  isRestoredDraft,
  readDraft,
  writeDraft,
} from "./pin-draft-persistence";
import { isUnreachable } from "@/lib/server-reach";
import { saveNodeChange } from "./node-change-outbox";
import { nodeUpdateCommand } from "./node-history";
import { useRecordNodeHistory } from "./use-node-history";
import { useTitleEditBaseline } from "./use-title-edit-baseline";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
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
  const recordNodeHistory = useRecordNodeHistory();
  const titleBaseline = useTitleEditBaseline(initialTitle);

  const [titleFocused, setTitleFocused] = useState(false);
  const [titleState, setTitleState] = useState(() => {
    const draft = readDraft(titleKey);
    return {
      titleKey,
      lastSeenInitial: initialTitle,
      name: draft ?? initialTitle,
      focusedPreviousTitle: null as string | null,
      showDraftIndicator: draft !== null && isRestoredDraft(titleKey),
    };
  });
  const [pending, startTransition] = useTransition();

  if (
    initialTitle !== titleState.lastSeenInitial ||
    titleKey !== titleState.titleKey
  ) {
    const sameTitleDraft = titleKey === titleState.titleKey;
    const draft = readDraft(titleKey);
    setTitleState({
      titleKey,
      lastSeenInitial: initialTitle,
      name:
        titleFocused && sameTitleDraft
          ? titleState.name
          : draft ?? initialTitle,
      focusedPreviousTitle:
        titleFocused && sameTitleDraft ? titleState.lastSeenInitial : null,
      showDraftIndicator: draft !== null && isRestoredDraft(titleKey),
    });
  }
  const name = titleState.name;
  const showDraftIndicator = titleState.showDraftIndicator;

  // Hide the "unsaved draft restored" indicator after 3s (D-38 / UI-SPEC).
  // useEffect runs once when showDraftIndicator becomes true; cleanup cancels the timer.
  useEffect(() => {
    if (!showDraftIndicator) return;
    const t = setTimeout(() => {
      setTitleState((current) => ({
        ...current,
        showDraftIndicator: false,
      }));
    }, 3000);
    return () => clearTimeout(t);
  }, [showDraftIndicator]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const v = e.target.value;
    setTitleState((current) => ({
      ...current,
      name: v,
      focusedPreviousTitle: null,
    }));
    writeDraft(titleKey, v);
    // 03.5-09 polish: optimistic title update on every keystroke so popup
    // close/expand + reopen, and sidebar swap, all reflect the latest typed
    // title before the server round-trip completes. Server save still
    // fires on blur via saveNodeChange below.
    dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: v });
  }

  function handleBlur() {
    setTitleFocused(false);
    const baseline = titleBaseline.take();
    const trimmed = name.trim();
    const focusedPreviousTitle = titleState.focusedPreviousTitle;
    setTitleState((current) => ({ ...current, focusedPreviousTitle: null }));
    if (focusedPreviousTitle !== null && trimmed === focusedPreviousTitle.trim()) {
      setTitleState((current) => ({
        ...current,
        name: initialTitle,
        focusedPreviousTitle: null,
      }));
      clearDraft(titleKey);
      return;
    }
    if (trimmed === baseline.trim()) {
      if (initialTitle !== baseline) {
        dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
      }
      // No change — clear the draft (it equals the saved value).
      clearDraft(titleKey);
      return;
    }
    if (trimmed.length === 0) {
      // Don't allow untitled nodes. Revert to the server auto-name.
      setTitleState((current) => ({
        ...current,
        name: baseline,
        focusedPreviousTitle: null,
      }));
      clearDraft(titleKey);
      dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
      return;
    }

    const savedTitle = baseline;
    startTransition(async () => {
      // Through the Node outbox, as Location and Category go: a Tag typed
      // before a new Node finished saving went out with its stand-in id and
      // the server dropped it ("Node not found"). The outbox holds it until
      // the Node has its real id, and keeps it while offline (KAL-684). (A
      // rejection left to the transition would close the viewer.)
      const result = await saveNodeChange(walkthroughId, nodeId, { title: trimmed }).catch(
        () => null,
      );
      // Unreachable and not kept by the outbox: keep the typed title and its
      // draft; draft-resend.ts sends it once the connection is back.
      if (!result || isUnreachable(result)) return;
      if (result.ok) {
        clearDraft(titleKey);
        // A queued change has no server copy yet to undo back to.
        if (!("queued" in result)) {
          recordNodeHistory(
            nodeUpdateCommand(walkthroughId, nodeId, { title: savedTitle }, { title: trimmed }),
          );
        }
        dispatchWalkthroughEvent("walkthrough.node.updated", {
          walkthroughId,
          nodeId,
          fields: { title: trimmed },
        });
      } else {
        // Refused for good: the draft would only bring the refused title back.
        clearDraft(titleKey);
        dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
        setTitleState((current) => ({
          ...current,
          name: baseline,
          focusedPreviousTitle: null,
        }));
      }
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      (e.currentTarget as HTMLInputElement).blur();
    } else if (e.key === "Escape") {
      setTitleState((current) => ({
        ...current,
        name: initialTitle,
        focusedPreviousTitle: null,
      }));
      clearDraft(titleKey);
      (e.currentTarget as HTMLInputElement).blur();
    }
  }

  return (
    <>
      <header className={POPUP_HEAD_CLASS}>
        {/* 03.5-09 polish: header rearranged — close on the LEFT, title
            centered (text-center on a flex-1 input), expand on the RIGHT. */}
        <button
          type="button"
          aria-label="Close popup"
          title="Close"
          onClick={() => dispatch({ type: "POPUP_CLOSED", pinId: nodeId })}
          className={POPUP_HEAD_BTN_CLASS}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
            <path
              d="M6 6l12 12M6 18 18 6"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
            />
          </svg>
        </button>
        {/* Before the Tag in the page, drawn last (order-last): Tab from
            the Tag goes on to Category and Location, not to this button,
            where typing a Location fired tool shortcuts instead. */}
        <button
          type="button"
          aria-label="Expand to sidebar"
          title="Expand to sidebar"
          onClick={() => {
            dispatch({ type: "POPUP_CLOSED", pinId: nodeId });
            dispatch({ type: "SIDEBAR_OPENED", pinId: nodeId });
          }}
          className={`${POPUP_HEAD_BTN_CLASS} order-last`}
        >
          {/* 03.5-09 polish round 3: same panel-right-open geometry as
              user-supplied Downloads/expand_icon.svg, but viewBox tightened
              to the content's actual bounding box (was 180x117 with ~40%
              empty padding — that's why it looked smaller than the close
              button) and stroke bumped to 9 so the rendered weight matches
              the close × at 16x16. */}
          <svg
            viewBox="20 17 124 84"
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
          >
            <rect
              x="27"
              y="24"
              width="110"
              height="90"
              rx="13"
              stroke="currentColor"
              strokeWidth={9}
            />
            <line
              x1="107"
              y1="25"
              x2="107"
              y2="113"
              stroke="currentColor"
              strokeWidth={9}
              strokeLinecap="round"
            />
            <path
              d="M61 69H96"
              stroke="currentColor"
              strokeWidth={9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M83 56L96 69L83 82"
              stroke="currentColor"
              strokeWidth={9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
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
            setTitleFocused(true);
            titleBaseline.begin();
            if (freshFocus) e.currentTarget.select();
          }}
          disabled={pending}
          aria-label="Tag"
          className={`${POPUP_TITLE_INPUT_CLASS} text-center`}
        />
      </header>
      {showDraftIndicator && (
        <div className={POPUP_DRAFT_INDICATOR_CLASS}>unsaved draft restored</div>
      )}
    </>
  );
}
