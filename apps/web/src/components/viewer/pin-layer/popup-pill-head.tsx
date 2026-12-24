"use client";

import { NodeTitleInput } from "./node-title-input";
import {
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type KeyboardEvent,
} from "react";
import { isUnreachable } from "@/lib/server-reach";
import { nodeUpdateCommand } from "./node-history";
import { useTrackNodeStep } from "./use-node-history";
import { useTagSaves } from "./use-tag-saves";
import { useKeepTagSelected, useTitleEditBaseline } from "./use-title-edit-baseline";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { PinLayerAction } from "./pin-state";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import {
  POPUP_PILL_HEAD_CLASS,
  POPUP_PILL_PLUS_BTN_CLASS,
  POPUP_TITLE_INPUT_CLASS,
} from "./popup-styles";

export type PopupPillHeadProps = {
  walkthroughId: string;
  nodeId: string;
  initialTitle: string;
  freshFocus: boolean;
  onPlusClick: () => void;
  dispatch: Dispatch<PinLayerAction>;
};

export function PopupPillHead({
  walkthroughId,
  nodeId,
  initialTitle,
  freshFocus,
  onPlusClick,
  dispatch,
}: PopupPillHeadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const titleKey = draftKey.node(walkthroughId, nodeId, "title");
  const trackNodeStep = useTrackNodeStep();
  const titleBaseline = useTitleEditBaseline(initialTitle, nodeId);
  const tagSaves = useTagSaves(walkthroughId, nodeId, titleBaseline);
  useKeepTagSelected(inputRef, titleKey);
  const [titleFocused, setTitleFocused] = useState(false);
  const [titleState, setTitleState] = useState(() => ({
    titleKey,
    lastSeenInitial: initialTitle,
    name: readDraft(titleKey) ?? initialTitle,
    focusedPreviousTitle: null as string | null,
  }));
  const [pending, startTransition] = useTransition();

  if (
    initialTitle !== titleState.lastSeenInitial ||
    titleKey !== titleState.titleKey
  ) {
    const sameTitleDraft = titleKey === titleState.titleKey;
    setTitleState({
      titleKey,
      lastSeenInitial: initialTitle,
      name:
        titleFocused && sameTitleDraft
          ? titleState.name
          : sameTitleDraft ? initialTitle : readDraft(titleKey) ?? initialTitle,
      focusedPreviousTitle:
        titleFocused && sameTitleDraft ? titleState.lastSeenInitial : null,
    });
  }
  const name = titleState.name;

  function handleChange(value: string) {
    setTitleState((current) => ({
      ...current,
      name: value,
      focusedPreviousTitle: null,
    }));
    writeDraft(titleKey, value);
    tagSaves.typed(value);
    dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: value });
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
      clearDraft(titleKey);
      return;
    }
    if (trimmed.length === 0) {
      tagSaves.takeBack(baseline);
      setTitleState((current) => ({
        ...current,
        name: baseline,
        focusedPreviousTitle: null,
      }));
      clearDraft(titleKey);
      dispatch({
        type: "NODE_TITLE_OPTIMISTIC",
        pinId: nodeId,
        title: baseline,
      });
      return;
    }
    const savedTitle = baseline;
    startTransition(() => trackNodeStep(async () => {
      // Through the Node outbox (KAL-684 / #377): keeps offline renames on
      // this device and sends them automatically once back online.
      const result = await tagSaves.finish(trimmed, savedTitle).catch(() => null);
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

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      setTitleState((current) => ({
        ...current,
        name: initialTitle,
        focusedPreviousTitle: null,
      }));
      clearDraft(titleKey);
      event.currentTarget.blur();
    }
  }

  return (
    <div className={POPUP_PILL_HEAD_CLASS}>
      <NodeTitleInput
        ref={inputRef}
        data-testid="popup-title"
        value={name}
        onValueChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        placeholder="Untitled node"
        autoFocus={freshFocus}
        onFocus={(event) => {
          setTitleFocused(true);
          titleBaseline.begin();
          if (freshFocus) event.currentTarget.select();
        }}
        disabled={pending}
        aria-label="Tag"
        className={POPUP_TITLE_INPUT_CLASS}
      />
      <button
        type="button"
        aria-label="Add notes"
        title="Add notes"
        className={POPUP_PILL_PLUS_BTN_CLASS}
        onClick={onPlusClick}
      >
        {"+"}
      </button>
    </div>
  );
}
