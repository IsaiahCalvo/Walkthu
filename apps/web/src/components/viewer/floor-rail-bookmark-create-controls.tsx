"use client";

import { useState, type ReactNode, type RefObject } from "react";
import { normalizeBookmarkSheetInput, type RailBookmark } from "./floor-rail-model";
import {
  draftFromExistingBookmark,
  invalidGroupDraftCount,
  newGroupBookmarkDraft,
  type GroupBookmarkDraft,
} from "./floor-rail-bookmarks-model";
import { RailIcon } from "./floor-rail-icons";
import { RAIL_ACCENT, RAIL_DANGER, RAIL_TEXT_MUTED } from "./floor-rail-bookmark-styles";

export function BookmarkCreateMenu({
  menuRef,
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
  menuRef: RefObject<HTMLDivElement | null>;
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
  return (
    <div className="border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-3">
      <div ref={menuRef} className="relative">
        <button
          type="button"
          onClick={onToggleCreateMenu}
          className="flex w-full items-center justify-center gap-[6px] rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-medium text-white hover:brightness-110"
        >
          <RailIcon name="plus" size={14} color="#ffffff" />
          Add Bookmark
        </button>

        {showCreateMenu ? (
          <div className="absolute bottom-full left-0 right-0 z-[1000] mb-1 rounded-lg border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-1 shadow-[0_4px_12px_rgba(0,0,0,0.28)]">
            <button
              type="button"
              onClick={onOpenGroupModal}
              className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
            >
              <RailIcon name="folder" size={14} color={RAIL_TEXT_MUTED} />
              New Bookmark Group
            </button>
            <div className="border-t border-[var(--border-1)] px-3 py-2">
              <input
                type="text"
                placeholder="Bookmark name"
                value={newBookmarkName}
                onChange={(event) => onBookmarkNameChange(event.target.value)}
                className="mb-2 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-2 text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
              />
              <input
                type="text"
                placeholder="Page number"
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
                Current Page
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
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[rgba(0,0,0,0.7)]"
      onClick={onClose}
    >
      <div
        className="max-h-[80vh] w-[90%] max-w-[600px] overflow-auto rounded-xl border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h3 className="m-0 text-[18px] font-semibold text-[var(--text-primary)]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
          >
            <RailIcon name="close" size={18} color="currentColor" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function sanitizeDraftSheet(value: string, maxSheetNumber: number): number | null {
  const normalized = normalizeBookmarkSheetInput(value, maxSheetNumber);
  return normalized ? Number.parseInt(normalized, 10) : null;
}

function GroupDraftList({
  drafts,
  maxSheetNumber,
  onUpdateDraft,
  onRemoveDraft,
  onAddNewDraft,
}: {
  drafts: GroupBookmarkDraft[];
  maxSheetNumber: number;
  onUpdateDraft: (index: number, updates: Partial<GroupBookmarkDraft>) => void;
  onRemoveDraft: (index: number) => void;
  onAddNewDraft: () => void;
}) {
  return (
    <div className="mb-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[13px] font-medium text-[var(--text-muted)]">
          Bookmarks ({drafts.length})
        </span>
        <button
          type="button"
          onClick={onAddNewDraft}
          className="flex items-center gap-[6px] rounded-md bg-[var(--bg-elev-2)] px-3 py-[6px] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)]"
        >
          <RailIcon name="plus" size={12} color="currentColor" />
          New Bookmark
        </button>
      </div>

      <div className="max-h-[300px] overflow-y-auto rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)]">
        {drafts.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13px] text-[var(--text-muted)]">
            No bookmarks added yet. Add existing bookmarks or create new ones.
          </div>
        ) : (
          drafts.map((draft, index) => (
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
                      Page {draft.sheetNumber ?? "N/A"}
                    </div>
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(event) =>
                        onUpdateDraft(index, { name: event.target.value })
                      }
                      placeholder="Bookmark name"
                      className="w-full rounded border border-[var(--border-1)] bg-[var(--bg-elev-2)] px-2 py-[6px] text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                    />
                    <input
                      type="text"
                      value={draft.sheetNumber ? String(draft.sheetNumber) : ""}
                      onChange={(event) =>
                        onUpdateDraft(index, {
                          sheetNumber: sanitizeDraftSheet(
                            event.target.value,
                            maxSheetNumber,
                          ),
                        })
                      }
                      placeholder="Page number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      className="w-full rounded border border-[var(--border-1)] bg-[var(--bg-elev-2)] px-2 py-[6px] text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                    />
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => onRemoveDraft(index)}
                title="Remove"
                className="shrink-0 rounded p-1 hover:bg-[var(--destructive-bg)]"
              >
                <RailIcon name="trash" size={14} color={RAIL_DANGER} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function ExistingBookmarkPicker({
  candidates,
  drafts,
  onAddExisting,
}: {
  candidates: RailBookmark[];
  drafts: GroupBookmarkDraft[];
  onAddExisting: (bookmark: RailBookmark) => void;
}) {
  const available = candidates.filter(
    (bookmark) => !drafts.some((draft) => draft.id === bookmark.id && draft.isExisting),
  );

  return (
    <div className="mb-5">
      <span className="mb-2 block text-[13px] font-medium text-[var(--text-muted)]">
        Add Existing Bookmarks
      </span>
      <div className="max-h-[150px] overflow-y-auto rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-2">
        {available.length === 0 ? (
          <div className="p-5 text-center text-[12px] text-[var(--text-muted)]">
            No existing bookmarks available
          </div>
        ) : (
          available.map((bookmark) => (
            <button
              key={bookmark.id}
              type="button"
              onClick={() => onAddExisting(bookmark)}
              className="mb-1 flex w-full items-center justify-between rounded px-3 py-2 text-left text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
            >
              <span>{bookmark.name}</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Page {bookmark.sheetNumber ?? "N/A"}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

function ModalFooter({
  error,
  onCancel,
  confirmLabel,
  onConfirm,
}: {
  error: string | null;
  onCancel: () => void;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  return (
    <>
      {error ? (
        <div className="mb-3 text-[12px]" style={{ color: RAIL_DANGER }}>
          {error}
        </div>
      ) : null}
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md bg-[var(--bg-elev-2)] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-md px-4 py-2 text-[13px] font-medium text-white hover:brightness-110"
          style={{ background: RAIL_ACCENT }}
        >
          {confirmLabel}
        </button>
      </div>
    </>
  );
}

// Survey's "Create Bookmark Group" modal: group name plus a mixed draft list
// of new bookmarks (name + page) and existing root bookmarks to reparent.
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
}) {
  const [error, setError] = useState<string | null>(null);

  const handleSave = () => {
    if (!groupName.trim()) {
      setError("Please enter a name for the bookmark group.");
      return;
    }
    if (drafts.length === 0) {
      setError("Please add at least one bookmark to the group.");
      return;
    }
    if (invalidGroupDraftCount(drafts, maxSheetNumber) > 0) {
      setError(
        "Please ensure all new bookmarks have both a name and a valid page number.",
      );
      return;
    }
    setError(null);
    onSave();
  };

  return (
    <ModalShell title="Create Bookmark Group" onClose={onClose}>
      <div className="mb-5">
        <label className="mb-2 block text-[13px] font-medium text-[var(--text-muted)]">
          Group Name
        </label>
        <input
          type="text"
          value={groupName}
          onChange={(event) => onGroupNameChange(event.target.value)}
          placeholder="Enter bookmark group name"
          autoFocus
          className="w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-[10px] text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
        />
      </div>

      <GroupDraftList
        drafts={drafts}
        maxSheetNumber={maxSheetNumber}
        onUpdateDraft={(index, updates) =>
          onDraftsChange(
            drafts.map((draft, i) => (i === index ? { ...draft, ...updates } : draft)),
          )
        }
        onRemoveDraft={(index) => onDraftsChange(drafts.filter((_, i) => i !== index))}
        onAddNewDraft={() =>
          onDraftsChange([...drafts, newGroupBookmarkDraft(activeSheetNumber)])
        }
      />

      {existingCandidates.length > 0 ? (
        <ExistingBookmarkPicker
          candidates={existingCandidates}
          drafts={drafts}
          onAddExisting={(bookmark) =>
            onDraftsChange([...drafts, draftFromExistingBookmark(bookmark)])
          }
        />
      ) : null}

      <ModalFooter
        error={error}
        onCancel={onClose}
        confirmLabel="Create Group"
        onConfirm={handleSave}
      />
    </ModalShell>
  );
}

// Survey's "Add Bookmarks to Group" modal for an existing folder.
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
    if (drafts.length === 0) {
      setError("Please add at least one bookmark to the group.");
      return;
    }
    if (invalidGroupDraftCount(drafts, maxSheetNumber) > 0) {
      setError(
        "Please ensure all new bookmarks have both a name and a valid page number.",
      );
      return;
    }
    setError(null);
    onSave();
  };

  return (
    <ModalShell title="Add Bookmarks to Group" onClose={onClose}>
      <div className="mb-5">
        <label className="mb-2 block text-[13px] font-medium text-[var(--text-muted)]">
          Group Name
        </label>
        <div className="rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-[10px] text-[13px] text-[var(--text-primary)]">
          {targetGroupName}
        </div>
      </div>

      <GroupDraftList
        drafts={drafts}
        maxSheetNumber={maxSheetNumber}
        onUpdateDraft={(index, updates) =>
          onDraftsChange(
            drafts.map((draft, i) => (i === index ? { ...draft, ...updates } : draft)),
          )
        }
        onRemoveDraft={(index) => onDraftsChange(drafts.filter((_, i) => i !== index))}
        onAddNewDraft={() =>
          onDraftsChange([...drafts, newGroupBookmarkDraft(activeSheetNumber)])
        }
      />

      {existingCandidates.length > 0 ? (
        <ExistingBookmarkPicker
          candidates={existingCandidates}
          drafts={drafts}
          onAddExisting={(bookmark) =>
            onDraftsChange([...drafts, draftFromExistingBookmark(bookmark)])
          }
        />
      ) : null}

      <ModalFooter
        error={error}
        onCancel={onClose}
        confirmLabel="Add Bookmarks"
        onConfirm={handleSave}
      />
    </ModalShell>
  );
}
