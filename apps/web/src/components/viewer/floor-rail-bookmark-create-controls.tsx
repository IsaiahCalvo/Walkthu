"use client";

import SectionIconButton from "./survey/components/SectionIconButton";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  normalizeBookmarkSheetInput,
  type RailBookmark,
} from "./floor-rail-model";
import {
  draftFromExistingBookmark,
  invalidGroupDraftCount,
  newGroupBookmarkDraft,
  type GroupBookmarkDraft,
} from "./floor-rail-bookmarks-model";
import { RailIcon } from "./floor-rail-icons";
import { RAIL_TEXT_MUTED } from "./floor-rail-bookmark-styles";

export function BookmarkCreateMenu({
  placement = "footer",
  menuRef,
  triggerRef,
  showCreateMenu,
  entriesLength,
  newBookmarkName,
  newBookmarkSheet,
  onToggleCreateMenu,
  onOpenGroupModal,
  onBookmarkNameChange,
  onBookmarkSheetChange,
  onUseCurrentSheet,
  onCreateBookmark,
}: {
  placement?:"header"|"footer";
  menuRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  showCreateMenu: boolean;
  entriesLength: number;
  newBookmarkName: string;
  newBookmarkSheet: string;
  onToggleCreateMenu: () => void;
  onOpenGroupModal: () => void;
  onBookmarkNameChange: (value: string) => void;
  onBookmarkSheetChange: (value: string) => void;
  onUseCurrentSheet: () => void;
  onCreateBookmark: () => void;
}) {
  const menuId = useId();
  return (
    <div className={placement==="header"?"flex items-center":"border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-3"}>
      <div ref={menuRef} className={placement==="header"?"flex items-center":"relative"}>
        {placement==="header"?<SectionIconButton action="add" label="Add bookmark" aria-expanded={showCreateMenu} onClick={onToggleCreateMenu} triggerRef={triggerRef}/>:<button
          ref={triggerRef}
          type="button"
          onClick={onToggleCreateMenu}
          aria-expanded={showCreateMenu}
          aria-controls={menuId}
          className="flex w-full items-center justify-center gap-[6px] rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-medium text-white hover:brightness-110"
        >
          <RailIcon name="plus" size={14} color="#ffffff" />
          Add Bookmark
        </button>}

        {showCreateMenu ? (
          <div
            id={menuId}
            className={`absolute left-2 right-2 z-[1000] rounded-lg border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-1 shadow-[0_4px_12px_rgba(0,0,0,0.28)] ${placement==="header"?"top-full mt-1":"bottom-full mb-1"}`}
          >
            <button
              type="button"
              onClick={onOpenGroupModal}
              className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
            >
              <RailIcon name="folder" size={14} color={RAIL_TEXT_MUTED} />
              New folder
            </button>
            <div className="border-t border-[var(--border-1)] px-3 py-2">
              <label className="sr-only" htmlFor={`${menuId}-name`}>
                Bookmark name
              </label>
              <input
                id={`${menuId}-name`}
                type="text"
                placeholder="Bookmark name"
                value={newBookmarkName}
                onChange={(event) => onBookmarkNameChange(event.target.value)}
                className="mb-2 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-2 text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
              />
              <label className="sr-only" htmlFor={`${menuId}-sheet`}>
                Sheet number
              </label>
              <input
                id={`${menuId}-sheet`}
                type="text"
                placeholder="Sheet number"
                value={newBookmarkSheet}
                onChange={(event) =>
                  onBookmarkSheetChange(
                    normalizeBookmarkSheetInput(event.target.value, entriesLength),
                  )
                }
                inputMode="numeric"
                pattern="[0-9]*"
                className="mb-2 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-2 text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={onUseCurrentSheet}
                className="mb-2 w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-[6px] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover-strong)]"
              >
                Current Sheet
              </button>
              <button
                type="button"
                onClick={onCreateBookmark}
                className="w-full rounded bg-[var(--accent)] px-3 py-[6px] text-[12px] font-medium text-white hover:brightness-110"
              >
                Create Bookmark
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ModalShell({
  title,
  onClose,
  children,
  returnFocusRef,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );
  useEffect(() => {
    const overlay = overlayRef.current;
    const dialog = dialogRef.current;
    if (!overlay || !dialog) return;
    const returnTarget = returnFocusRef?.current ?? previousFocusRef.current;

    const siblingStates = Array.from(overlay.parentElement?.children ?? [])
      .filter((element) => element !== overlay)
      .map((element) => ({
        element,
        ariaHidden: element.getAttribute("aria-hidden"),
        wasInert: element.hasAttribute("inert"),
      }));
    for (const { element } of siblingStates) {
      element.setAttribute("aria-hidden", "true");
      element.setAttribute("inert", "");
    }

    const focusableElements = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (element) =>
          !element.hasAttribute("hidden") &&
          element.getAttribute("aria-hidden") !== "true",
      );
    const preferredFocus = dialog.querySelector<HTMLElement>(
      '[data-dialog-initial-focus="true"]',
    );
    if (preferredFocus) preferredFocus.focus();
    else if (!dialog.contains(document.activeElement)) focusableElements()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = focusableElements();
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const activeElement = document.activeElement;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (
        !dialog.contains(activeElement) ||
        (event.shiftKey && activeElement === first) ||
        (!event.shiftKey && activeElement === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      for (const { element, ariaHidden, wasInert } of siblingStates) {
        if (ariaHidden === null) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", ariaHidden);
        if (!wasInert) element.removeAttribute("inert");
      }
      if (returnTarget?.isConnected) returnTarget.focus();
    };
  }, [onClose, returnFocusRef]);

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[rgba(0,0,0,0.7)]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-[80vh] w-[90%] max-w-[600px] overflow-y-auto rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
      >
        <div className="mb-5 flex items-center justify-between">
          <h3
            id={titleId}
            className="m-0 text-[18px] font-semibold text-[var(--text-primary)]"
          >
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
          >
            <RailIcon name="close" size={18} color={RAIL_TEXT_MUTED} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function GroupDraftList({
  drafts,
  maxSheetNumber,
  onDraftsChange,
  activeSheetNumber,
  autoFocusNewBookmark = false,
}: {
  drafts: GroupBookmarkDraft[];
  maxSheetNumber: number;
  onDraftsChange: (drafts: GroupBookmarkDraft[]) => void;
  activeSheetNumber: number | null;
  autoFocusNewBookmark?: boolean;
}) {
  return (
    <div className="mb-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[13px] font-medium text-[var(--text-muted)]">
          Bookmarks ({drafts.length})
        </span>
        <button
          type="button"
          autoFocus={autoFocusNewBookmark}
          data-dialog-initial-focus={autoFocusNewBookmark ? "true" : undefined}
          onClick={() =>
            onDraftsChange([...drafts, newGroupBookmarkDraft(activeSheetNumber)])
          }
          className="flex items-center gap-[6px] rounded-md bg-[var(--bg-elev-2)] px-3 py-[6px] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)]"
        >
          <RailIcon name="plus" size={12} color="currentColor" />
          New Bookmark
        </button>
      </div>
      {drafts.length ? (
        <div className="max-h-[300px] overflow-y-auto rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)]">
          {drafts.map((draft, index) => (
            <div
              key={draft.id}
              className="flex items-start gap-2 p-3 [&:not(:last-child)]:border-b [&:not(:last-child)]:border-[var(--border-1)]"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {draft.isExisting ? (
                  <>
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      {draft.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Sheet {draft.sheetNumber ?? "unavailable"}
                    </div>
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      aria-label={`Bookmark ${index + 1} name`}
                      value={draft.name}
                      onChange={(event) =>
                        onDraftsChange(
                          drafts.map((item, draftIndex) =>
                            draftIndex === index
                              ? { ...item, name: event.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder="Bookmark name"
                      className="w-full rounded border border-[var(--border-1)] bg-[var(--bg-elev-2)] px-2 py-[6px] text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                    />
                    <input
                      type="text"
                      aria-label={`Bookmark ${index + 1} sheet`}
                      value={draft.sheetNumber ? String(draft.sheetNumber) : ""}
                      onChange={(event) => {
                        const normalized = normalizeBookmarkSheetInput(
                          event.target.value,
                          maxSheetNumber,
                        );
                        onDraftsChange(
                          drafts.map((item, draftIndex) =>
                            draftIndex === index
                              ? {
                                  ...item,
                                  sheetNumber: normalized
                                    ? Number.parseInt(normalized, 10)
                                    : null,
                                }
                              : item,
                          ),
                        );
                      }}
                      placeholder="Sheet number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      className="w-full rounded border border-[var(--border-1)] bg-[var(--bg-elev-2)] px-2 py-[6px] text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                    />
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  onDraftsChange(drafts.filter((_, draftIndex) => draftIndex !== index))
                }
                aria-label={`Remove ${draft.name || `bookmark ${index + 1}`}`}
                className="shrink-0 rounded p-1 hover:bg-[var(--destructive-bg)]"
              >
                <RailIcon name="trash" size={14} color="#ff6b6b" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-5 py-6 text-center text-[13px] text-[var(--text-muted)]">
          Add an existing or new bookmark.
        </div>
      )}
    </div>
  );
}

function ExistingBookmarkPicker({
  candidates,
  drafts,
  onDraftsChange,
}: {
  candidates: RailBookmark[];
  drafts: GroupBookmarkDraft[];
  onDraftsChange: (drafts: GroupBookmarkDraft[]) => void;
}) {
  const available = candidates.filter(
    (bookmark) =>
      !drafts.some((draft) => draft.isExisting && draft.id === bookmark.id),
  );
  if (!available.length) return null;
  return (
    <div className="mb-5">
      <span className="mb-2 block text-[13px] font-medium text-[var(--text-muted)]">
        Add Existing Bookmarks
      </span>
      <div className="max-h-[150px] overflow-y-auto rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-2">
        {available.map((bookmark) => (
          <button
            key={bookmark.id}
            type="button"
            onClick={() =>
              onDraftsChange([...drafts, draftFromExistingBookmark(bookmark)])
            }
            aria-label={`Add ${bookmark.name} to group`}
            className="mb-1 flex w-full items-center justify-between rounded px-3 py-2 text-left text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
          >
            <span>{bookmark.name}</span>
            <span className="text-[11px] text-[var(--text-muted)]">
              Sheet {bookmark.sheetNumber ?? "unavailable"}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ModalFooter({
  error,
  confirmLabel,
  onClose,
  onSave,
}: {
  error: string | null;
  confirmLabel: string;
  onClose: () => void;
  onSave: () => void;
}) {
  return (
    <>
      {error ? (
        <p role="alert" className="mb-3 text-[12px] text-[#ff6b6b]">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-[var(--border-2)] px-3 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onSave}
          className="rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-medium text-white hover:brightness-110"
        >
          {confirmLabel}
        </button>
      </div>
    </>
  );
}

function draftError(drafts: GroupBookmarkDraft[], maxSheetNumber: number) {
  if (!drafts.length) return "Add at least one bookmark to the group.";
  if (invalidGroupDraftCount(drafts, maxSheetNumber)) {
    return "Use a name and valid sheet number for every new bookmark.";
  }
  return null;
}

export function BookmarkGroupModal({
  groupName,
  drafts,
  existingCandidates,
  activeSheetNumber,
  maxSheetNumber,
  onGroupNameChange,
  onDraftsChange,
  onClose,
  onSave,
  returnFocusRef,
}: {
  groupName: string;
  drafts: GroupBookmarkDraft[];
  existingCandidates: RailBookmark[];
  activeSheetNumber: number | null;
  maxSheetNumber: number;
  onGroupNameChange: (value: string) => void;
  onDraftsChange: (drafts: GroupBookmarkDraft[]) => void;
  onClose: () => void;
  onSave: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const groupNameId = useId();
  const [error, setError] = useState<string | null>(null);
  const handleSave = () => {
    if (!groupName.trim()) {
      setError("Enter a group name.");
      return;
    }
    const nextError = draftError(drafts, maxSheetNumber);
    if (nextError) {
      setError(nextError);
      return;
    }
    setError(null);
    onSave();
  };
  return (
    <ModalShell
      title="Create Bookmark Group"
      onClose={onClose}
      returnFocusRef={returnFocusRef}
    >
      <label
        htmlFor={groupNameId}
        className="mb-2 block text-[13px] font-medium text-[var(--text-muted)]"
      >
        Group name
      </label>
      <input
        id={groupNameId}
        type="text"
        value={groupName}
        onChange={(event) => onGroupNameChange(event.target.value)}
        placeholder="Enter bookmark group name"
        autoFocus
        data-dialog-initial-focus="true"
        className="mb-5 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-[10px] text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
      />
      <GroupDraftList
        drafts={drafts}
        maxSheetNumber={maxSheetNumber}
        onDraftsChange={onDraftsChange}
        activeSheetNumber={activeSheetNumber}
      />
      <ExistingBookmarkPicker
        candidates={existingCandidates}
        drafts={drafts}
        onDraftsChange={onDraftsChange}
      />
      <ModalFooter
        error={error}
        confirmLabel="Create Group"
        onClose={onClose}
        onSave={handleSave}
      />
    </ModalShell>
  );
}

export function BookmarkAddToGroupModal({
  targetGroupName,
  drafts,
  existingCandidates,
  activeSheetNumber,
  maxSheetNumber,
  onDraftsChange,
  onClose,
  onSave,
}: {
  targetGroupName: string;
  drafts: GroupBookmarkDraft[];
  existingCandidates: RailBookmark[];
  activeSheetNumber: number | null;
  maxSheetNumber: number;
  onDraftsChange: (drafts: GroupBookmarkDraft[]) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const handleSave = () => {
    const nextError = draftError(drafts, maxSheetNumber);
    if (nextError) {
      setError(nextError);
      return;
    }
    setError(null);
    onSave();
  };
  return (
    <ModalShell title={`Add Bookmarks to ${targetGroupName}`} onClose={onClose}>
      <GroupDraftList
        drafts={drafts}
        maxSheetNumber={maxSheetNumber}
        onDraftsChange={onDraftsChange}
        activeSheetNumber={activeSheetNumber}
        autoFocusNewBookmark
      />
      <ExistingBookmarkPicker
        candidates={existingCandidates}
        drafts={drafts}
        onDraftsChange={onDraftsChange}
      />
      <ModalFooter
        error={error}
        confirmLabel="Add Bookmarks"
        onClose={onClose}
        onSave={handleSave}
      />
    </ModalShell>
  );
}
