"use client";

import { afterExit } from "@/vendor/survey-viewer/src/utils/safariFirstFrames.js";
import { commitTypingIn } from "@/components/phone-sheet/sheet-motion";
import { PhoneSheet } from "@/components/phone-sheet";
import { createPortal } from "react-dom";
import { PanelRightIcon } from "@/components/ui/action-icons";
import { usePhoneLayout } from "@/lib/phone-layout";
import { MediaFileInput } from "./media-file-input";
import { useMediaDrop } from "./use-media-drop";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { ChangeEvent, Dispatch, KeyboardEvent, ReactNode, RefObject } from "react";
import { canGlide } from "@/lib/layout-glide";
import { MOTION_MS } from "@/lib/motion";
import { AudioCarousel } from "./audio-carousel";
import { AudioRangeControls } from "./audio-range-controls";
import { splitPendingUploads } from "./pin-state-media";
import type { DropMoment } from "./node-drop-moment";
import { MediaCarousel } from "./media-carousel";
import { MediaLightbox } from "./media-lightbox";
import { NodeTitleInput } from "./node-title-input";
import { useIsReadonly } from "../viewer-mode";
import {
  SIDEBAR_BODY_CLASS,
  SIDEBAR_CLOSED_CLASS,
  SIDEBAR_HEAD_BTN_CLASS,
  SIDEBAR_HEAD_CLASS,
  SIDEBAR_OPEN_CLASS,
  SIDEBAR_OUTER_CLASS,
  SIDEBAR_SHADOW_CLASS,
  SIDEBAR_SECTION_CLASS,
  SIDEBAR_SECTION_EYEBROW_CLASS,
  SIDEBAR_TITLE_INPUT_CLASS,
} from "./pin-sidebar-styles";
import { DeferredTipTapEditor } from "./deferred-tiptap-editor";
import type { ImageUploadHandler } from "./tiptap-image-upload";
import type { PendingMediaUpload, PinLayerAction, ToolbarLoadout } from "./pin-state";
import type {
  AudioRangeRecord,
  AudioRecordingRecord,
  MediaRecord,
  NodeRecord,
} from "@/lib/walkthroughs";
import { escapeAlreadyHandled } from "./editor-escape";

// Shared hover and press come from globals.css (no own hover fill here).
const SIDEBAR_ADD_BTN_CLASS =
  "flex h-8 flex-1 items-center pointer-coarse:min-h-11 justify-center rounded-md border border-[var(--divider-on-surface)] px-2 text-[12px] text-[var(--text-on-surface)]";

type PinSidebarPanelProps = {
  open: boolean;
  /** It lies over the drawing instead of taking room from it. */
  overlay?: boolean;
  node: NodeRecord | null;
  fields?: ReactNode;
  titleVal: string;
  notesContent: string | null;
  notesConflictBanner?: ReactNode;
  nodeMedia: MediaRecord[];
  pendingMediaUploads: ReadonlyArray<PendingMediaUpload>;
  nodeAudio: MediaRecord[];
  activeRecording: AudioRecordingRecord | null;
  latestCompletedRecording: AudioRecordingRecord | null;
  audioRanges: ReadonlyArray<AudioRangeRecord>;
  audioLoaded?: boolean;
  dropMoment?: DropMoment | null;
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  dispatch: Dispatch<PinLayerAction>;
  imageUploadHandler?: ImageUploadHandler;
  fileInputRef: RefObject<HTMLInputElement | null>;
  lightboxIndex: number | null;
  onTitleChange: (value: string) => void;
  onTitleBlur: () => void;
  onTitleFocus?: () => void;
  onFilesSelected: (event: ChangeEvent<HTMLInputElement>) => void;
  onRetryMediaUpload: (localId: string) => void;
  onDismissMediaUpload: (localId: string) => void;
  onCloseSidebar: () => void;
  onMediaItemClick: (index: number) => void;
  onCloseLightbox: () => void;
  onDeleteMedia: (mediaId: string) => void;
  onNotesChange: (json: string) => void;
};

export function PinSidebarPanel({
  open,
  overlay = false,
  node,
  fields = null,
  titleVal,
  notesContent,
  notesConflictBanner = null,
  nodeMedia,
  pendingMediaUploads,
  nodeAudio,
  activeRecording,
  latestCompletedRecording,
  audioRanges,
  audioLoaded = true,
  dropMoment = null,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  dispatch,
  imageUploadHandler,
  fileInputRef,
  lightboxIndex,
  onTitleChange,
  onTitleBlur,
  onTitleFocus,
  onFilesSelected,
  onRetryMediaUpload,
  onDismissMediaUpload,
  onCloseSidebar,
  onMediaItemClick,
  onCloseLightbox,
  onDeleteMedia,
  onNotesChange,
}: PinSidebarPanelProps) {
  const readonly = useIsReadonly();
  const mediaDrop = useMediaDrop({ inputRef: fileInputRef, enabled: open && !readonly, label: "Drop to add to this Node" });
  const { audio: waitingAudio, media: waitingMedia } = splitPendingUploads(pendingMediaUploads);
  const showInner = open && node !== null;
  const nodeId = node?.id ?? null;
  const asideRef = useRef<HTMLElement>(null);
  const contentRef = useRetainedSidebarContent(showInner, asideRef);
  const titleRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<{ frame: number | null; timer: number | null }>({
    frame: null,
    timer: null,
  });

  // Expand menu unmounts with the pop-up, so focus would fall to the page
  // (#616). It moves into the panel: to the Tag field for a keyboard user, to
  // the panel itself after a press, so a finger doesn't raise the keyboard.
  useLayoutEffect(() => {
    if (!open || !nodeId || asideRef.current?.closest('[aria-hidden="true"]')) return;
    const keyboard = document.documentElement.dataset.focusRing === "keyboard";
    (keyboard ? titleRef.current : asideRef.current)?.focus({ preventScroll: true });
  }, [open, nodeId]);

  // Closing goes back to the Node's pop-up; focus goes back to its Expand
  // menu when it was in the panel.
  // On a phone it is a bottom sheet: Back closes it before it leaves the
  // walk, and a swipe down anywhere on it closes it (Survey's sheets).
  const phone = usePhoneLayout();
  const closeSidebar = useCallback(() => {
    const aside = asideRef.current;
    const hadFocus = aside?.contains(document.activeElement);
    // What you were typing (the Tag) is saved before it goes (Survey KAL-461).
    commitTypingIn(aside);
    const viewer = aside?.closest('[data-testid="walkthrough-viewer"]') ?? document;
    onCloseSidebar();
    if (!hadFocus || !nodeId) return;
    const focusExpand = () => {
      if (aside?.parentElement?.closest('[aria-hidden="true"]')) return true;
      const button = [...viewer.querySelectorAll<HTMLElement>('[data-testid="pin-popup"]')]
        .find((popup) => popup.dataset.pinId === nodeId)
        ?.querySelector<HTMLElement>('[data-testid="popup-expand"]');
      button?.focus({ preventScroll: true });
      return Boolean(button);
    };
    pendingFocus.current.frame = window.requestAnimationFrame(() => {
      if (!focusExpand()) pendingFocus.current.timer = window.setTimeout(focusExpand, 50);
    });
  }, [nodeId, onCloseSidebar]);
  const lastPhoneSheet = useRef<{ title: ReactNode; body: ReactNode } | null>(null);

  // A focus still waiting when the panel unmounts would land on whatever is
  // on screen by then.
  useEffect(() => {
    const pending = pendingFocus.current;
    return () => {
      if (pending.frame !== null) window.cancelAnimationFrame(pending.frame);
      if (pending.timer !== null) window.clearTimeout(pending.timer);
    };
  }, []);

  // Escape closes the panel as it closes the pop-up (#615). A menu or list
  // open inside it takes the key first; so does the photo viewer.
  // Bind in the same commit as focus so the first Escape cannot be lost.
  useLayoutEffect(() => {
    if (!open || !nodeId || lightboxIndex !== null) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        escapeAlreadyHandled(event) ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      const aside = asideRef.current;
      if (!aside || aside.closest('[aria-hidden="true"]')) return;
      if (aside.querySelector('[role="menu"], [role="listbox"]')) return;
      if (document.querySelector('dialog[open], [role="alertdialog"]:not([aria-hidden="true"])')) return;
      event.preventDefault();
      closeSidebar();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [closeSidebar, lightboxIndex, nodeId, open]);

  const titleInput = node ? (
    <NodeTitleInput
      ref={titleRef}
      data-testid="sidebar-title"
      value={titleVal}
      onValueChange={onTitleChange}
      onBlur={onTitleBlur}
      onFocus={onTitleFocus}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      placeholder="Untitled node"
      aria-label="Tag"
      className={SIDEBAR_TITLE_INPUT_CLASS}
    />
  ) : null;
  const body = node ? (
    <>
      {/* Lines up with the header's and the sections' left edge. */}
      {fields ? <div className="phone:-mx-4 [&>*]:px-4">{fields}</div> : null}

      <div className={`${SIDEBAR_BODY_CLASS} phone:-mx-4`}>
        {/* Two plain buttons in a row, not loose lines of text that read
            as labels. */}
        {readonly ? null : <div className="flex gap-2 border-b-[1px] border-[var(--divider-on-surface-quiet)] px-4 py-2">
          <button
            type="button"
            className={SIDEBAR_ADD_BTN_CLASS}
            onClick={() => fileInputRef.current?.click()}
          >
            Add photo or video
          </button>
          <button
            type="button"
            className={SIDEBAR_ADD_BTN_CLASS}
            onClick={() => dispatch({ type: "AUDIO_MODAL_OPENED", pinId: node.id })}
          >
            Add audio
          </button>
        </div>}
        <MediaFileInput inputRef={fileInputRef} onChange={onFilesSelected} />

        {(nodeMedia.length > 0 || waitingMedia.length > 0) && (
          <section className={SIDEBAR_SECTION_CLASS}>
            <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>Media</h3>
            <MediaCarousel
              items={nodeMedia}
              pendingUploads={waitingMedia}
              onItemClick={onMediaItemClick}
              onDeleted={onDeleteMedia}
              onRetryUpload={onRetryMediaUpload}
              onDismissUpload={onDismissMediaUpload}
            />
          </section>
        )}

        {nodeAudio.length + waitingAudio.length > 0 ? (
          <section className={SIDEBAR_SECTION_CLASS}>
            <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>Audio</h3>
            <AudioCarousel
              items={nodeAudio}
              waiting={waitingAudio}
              onRetryWaiting={onRetryMediaUpload}
              onRemoveWaiting={onDismissMediaUpload}
              onDeleted={onDeleteMedia}
            />
          </section>
        ) : !audioLoaded && (activeRecording || latestCompletedRecording) ? (
          <section className={SIDEBAR_SECTION_CLASS}>
            <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>Audio</h3>
            <div
              role="status"
              data-testid="sidebar-audio-loading"
              className="py-1 text-[11px] text-[var(--text-secondary)]"
            >
              Loading audio…
            </div>
          </section>
        ) : null}

        <section className={SIDEBAR_SECTION_CLASS}>
          <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>Walkthrough audio range</h3>
          {/* Keyed so an unfinished range can't carry over to the next Node. */}
          <AudioRangeControls
            key={node.id}
            nodeId={node.id}
            activeRecording={activeRecording}
            latestCompletedRecording={latestCompletedRecording}
            audioRanges={audioRanges}
            audioLoaded={audioLoaded}
            dropMoment={dropMoment}
          />
        </section>

        <section className={`${SIDEBAR_SECTION_CLASS} flex-1`}>
          <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>Notes</h3>
          {notesConflictBanner}
          <div className="-mx-2 flex flex-1 flex-col">
            <DeferredTipTapEditor
              content={notesContent}
              placeholder="Type notes for this node…"
              label="Node notes"
              density="full"
              onChange={onNotesChange}
              toolbarLoadout={toolbarLoadout}
              toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
              dispatch={dispatch}
              imageUploadHandler={imageUploadHandler}
            />
          </div>
        </section>
      </div>
    </>
  ) : null;
  const lightbox = (
    <MediaLightbox
      open={lightboxIndex !== null}
      items={nodeMedia}
      initialIndex={lightboxIndex ?? 0}
      onClose={onCloseLightbox}
    />
  );

  // On a phone the Node panel is the shared bottom sheet (PhoneSheet), as
  // Survey's marker sheet: Standard and Full heights, a pull up to Full,
  // typing grows it to Full and keeps the field above the keyboard
  // (--app-viewport-*), a swipe down anywhere closes it, it is modal (focus
  // in, Tab stays inside, Escape and Back close it, focus goes back), and it
  // slides out still showing the Node it showed.
  if (showInner) lastPhoneSheet.current = { title: titleInput, body };
  if (phone) {
    const shown = showInner ? { title: titleInput, body } : lastPhoneSheet.current;
    if (typeof document === "undefined") return null;
    return createPortal(
      <>
        {shown ? (
          <PhoneSheet
            open={showInner}
            onClose={closeSidebar}
            expandable
            label="Node"
            closeLabel="Close"
            testId="pin-sidebar"
            title={shown.title}
          >
            {shown.body}
          </PhoneSheet>
        ) : null}
        {lightbox}
      </>,
      document.body,
    );
  }

  return (
    <>
    <aside
      ref={asideRef}
      {...mediaDrop.dropProps}
      tabIndex={-1}
      data-testid="pin-sidebar"
      data-open={open}
      // Over the page in a narrow window: a mark's bar keeps clear of it.
      data-viewer-occluder={overlay && open ? "" : undefined}
      className={`${SIDEBAR_OUTER_CLASS} ${open ? `${SIDEBAR_OPEN_CLASS} ${SIDEBAR_SHADOW_CLASS}` : SIDEBAR_CLOSED_CLASS} outline-none`}
      aria-hidden={!open}
      inert={!open || undefined}
    >
      {showInner && node && (
        // display: contents, so the header, rows and body stay the aside's
        // own flex rows; the wrapper is only the one node that is kept on
        // screen while the closing sidebar slides out.
        <div ref={contentRef} className="contents">
          <header className={SIDEBAR_HEAD_CLASS}>
            {titleInput}

            <button
              type="button"
              aria-label="Collapse menu"
              data-tip="Collapse menu"
              onClick={closeSidebar}
              className={SIDEBAR_HEAD_BTN_CLASS}
            >
              <PanelRightIcon className="size-4" />
            </button>
          </header>

          {body}
        </div>
      )}
      {mediaDrop.veil}
      {lightbox}
    </aside>
    </>
  );
}

/**
 * The sidebar slides out with what it showed, not as an empty shell (owner
 * 2026-12-02: nothing cuts). On close React drops the content at once (the
 * node is gone), but leaves the removed subtree intact, so its wrapper goes
 * back into the sliding aside as a lifeless copy: no test ids, hidden from
 * assistive tech, no focus or clicks. It is dropped when the slide ends, or
 * at once if the sidebar opens again. Reduce motion: no copy, as before.
 */
export function useRetainedSidebarContent(
  showInner: boolean,
  asideRef: RefObject<HTMLElement | null>,
) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const lastContent = useRef<HTMLDivElement | null>(null);
  const wasShown = useRef(showInner);
  const callOffDrop = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const aside = asideRef.current;
    const was = wasShown.current;
    wasShown.current = showInner;
    if (showInner) {
      if (contentRef.current) lastContent.current = contentRef.current;
      aside?.querySelectorAll(":scope > [data-exit-ghost]").forEach((ghost) => ghost.remove());
      return;
    }
    const content = lastContent.current;
    lastContent.current = null;
    if (!was || !aside || !content || content.isConnected || !canGlide(aside)) return;
    content.querySelectorAll("[data-testid]").forEach((el) => el.removeAttribute("data-testid"));
    content.setAttribute("data-exit-ghost", "");
    content.setAttribute("aria-hidden", "true");
    content.setAttribute("inert", "");
    aside.insertBefore(content, aside.firstChild);
    callOffDrop.current?.();
    callOffDrop.current = afterExit(() => content.remove(), MOTION_MS.panel + 50);
  });
  return contentRef;
}
