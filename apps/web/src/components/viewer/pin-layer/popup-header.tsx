"use client";
import { ACTION_ICONS, CloseIcon } from "@/components/ui/action-icons";
import { NodeTitleInput } from "./node-title-input";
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
import { nodeUpdateCommand } from "./node-history";
import { useTrackNodeStep } from "./use-node-history";
import { useTagSaves } from "./use-tag-saves";
import { useKeepTagSelected, useTitleEditBaseline } from "./use-title-edit-baseline";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { PinLayerAction } from "./pin-state";

export type PopupHeaderProps = {
  walkthroughId: string;
  nodeId: string;
  initialTitle: string;
  freshFocus: boolean; // D-04: select-all on freshly-placed pin
  dispatch: Dispatch<PinLayerAction>;
  /**
   * Deletes the Node (asking first when it holds notes or media). A phone
   * has no Delete key, so this is the one way to remove a Node there, as
   * Drawboard's and Survey's picked-mark bars carry Delete.
   */
  onDelete?: () => void;
};

export function PopupHeader({
  walkthroughId,
  nodeId,
  initialTitle,
  freshFocus,
  dispatch,
  onDelete,
}: PopupHeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const titleKey = draftKey.node(walkthroughId, nodeId, "title");
  const trackNodeStep = useTrackNodeStep();
  const titleBaseline = useTitleEditBaseline(initialTitle, nodeId);
  const tagSaves = useTagSaves(walkthroughId, nodeId, titleBaseline);
  useKeepTagSelected(inputRef, titleKey);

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
    // Focused but not typed in yet: the name the save gave the Node shows.
    const typing = titleFocused && (sameTitleDraft || draft !== null);
    setTitleState({
      titleKey,
      lastSeenInitial: initialTitle,
      // A new Node gets its real id while its Tag is being typed: keep what
      // is in the box (confirm-placed-node.ts moved its draft along).
      name: typing ? titleState.name : sameTitleDraft ? initialTitle : draft ?? initialTitle,
      focusedPreviousTitle:
        titleFocused && sameTitleDraft ? titleState.lastSeenInitial : null,
      showDraftIndicator: !sameTitleDraft && draft !== null && isRestoredDraft(titleKey),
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

  function handleChange(v: string) {
    setTitleState((current) => ({
      ...current,
      name: v,
      focusedPreviousTitle: null,
    }));
    writeDraft(titleKey, v);
    tagSaves.typed(v);
    // 03.5-09 polish: optimistic title update on every keystroke so popup
    // close/expand + reopen, and sidebar swap, all reflect the latest typed
    // title before the server round-trip completes. The server gets it on a
    // pause in typing and on blur (tag-saves.ts).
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
      tagSaves.forget();
      clearDraft(titleKey);
      return;
    }
    if (trimmed === baseline.trim()) {
      tagSaves.takeBack(baseline);
      if (initialTitle !== baseline) {
        dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
      }
      // No change — clear the draft (it equals the saved value).
      clearDraft(titleKey);
      return;
    }
    if (trimmed.length === 0) {
      tagSaves.takeBack(baseline);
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
    startTransition(() => trackNodeStep(async () => {
      // Through the Node outbox, as Location and Category go: a Tag typed
      // before a new Node finished saving went out with its stand-in id and
      // the server dropped it ("Node not found"). The outbox holds it until
      // the Node has its real id, and keeps it while offline (KAL-684). (A
      // rejection left to the transition would close the viewer.)
      const result = await tagSaves.finish(trimmed, savedTitle).catch(() => null);
      // Unreachable and not kept by the outbox: keep the typed title and its
      // draft; draft-resend.ts sends it once the connection is back.
      if (!result || isUnreachable(result)) return null;
      if (result.ok) {
        clearDraft(titleKey);
        dispatchWalkthroughEvent("walkthrough.node.updated", {
          walkthroughId,
          nodeId,
          fields: { title: trimmed },
        });
        return nodeUpdateCommand(walkthroughId, nodeId, { title: savedTitle }, { title: trimmed });
      }
      // Refused for good: the draft would only bring the refused title back.
      clearDraft(titleKey);
      const kept = result.renamedTo ?? baseline;
      dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: kept });
      setTitleState((current) => ({
        ...current,
        name: kept,
        focusedPreviousTitle: null,
      }));
      return null;
    }));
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
        {/* Laid out as Survey's tap card: the Tag on the left, then a
            divider, Delete, Expand menu and Close on the right. The DOM keeps Close
            and Expand before the Tag so Tab from the Tag goes on to
            Category and Location; flex order draws them after it. */}
        <button
          type="button"
          aria-label="Close popup"
          title="Close"
          onClick={() => dispatch({ type: "POPUP_CLOSED", pinId: nodeId })}
          className={`${POPUP_HEAD_BTN_CLASS} order-[4]`}
        >
          <CloseIcon size={20} />
        </button>
        <span aria-hidden="true" className="order-[2] mx-0.5 h-[18px] w-px shrink-0 bg-[var(--divider-on-surface)]" />
        <button
          type="button"
          aria-label="Expand menu"
          title="Expand menu"
          data-testid="popup-expand"
          onClick={() => {
            dispatch({ type: "POPUP_CLOSED", pinId: nodeId });
            dispatch({ type: "SIDEBAR_OPENED", pinId: nodeId });
          }}
          className={`${POPUP_HEAD_BTN_CLASS} order-[3]`}
        >
          <ExpandMenuIcon />
        </button>
        {onDelete ? (
          <button
            type="button"
            aria-label="Delete Node"
            title="Delete Node"
            data-testid="popup-delete"
            onClick={onDelete}
            className={`${POPUP_HEAD_BTN_CLASS} order-[3] [&_svg]:h-[18px] [&_svg]:w-[18px] hover:text-[var(--danger-text)]`}
          >
            {ACTION_ICONS.delete}
          </button>
        ) : null}
        <NodeTitleInput
          ref={inputRef}
          data-testid="popup-title"
          value={name}
          onValueChange={handleChange}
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
          orderClassName="order-[1]"
          className={`${POPUP_TITLE_INPUT_CLASS} pl-1.5`}
        />
      </header>
      {showDraftIndicator && (
        <div className={POPUP_DRAFT_INDICATOR_CLASS}>unsaved draft restored</div>
      )}
    </>
  );
}

/** Survey's "Expand menu" glyph (`expandMenu` in Survey's Icons.jsx): a box
 * with a side column of short lines. One icon for this action in both apps. */
export function ExpandMenuIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.67" stroke="currentColor" strokeWidth={1.5} />
      <path d="M14 4.5V19.5" stroke="currentColor" strokeWidth={1.5} />
      <path d="M16.5 9H18M16.5 12H18M16.5 15H18" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
    </svg>
  );
}
