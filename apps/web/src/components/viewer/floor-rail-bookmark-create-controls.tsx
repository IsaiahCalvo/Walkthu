import type { RefObject } from "react";
import { normalizeBookmarkSheetInput } from "./floor-rail-model";
import { RailIcon } from "./floor-rail-icons";
import { RAIL_TEXT_MUTED } from "./floor-rail-bookmark-styles";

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
          <RailIcon name="plus" size={14} color={RAIL_TEXT_MUTED} />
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

export function BookmarkGroupModal({
  groupName,
  onGroupNameChange,
  onClose,
  onCreateFolder,
}: {
  groupName: string;
  onGroupNameChange: (value: string) => void;
  onClose: () => void;
  onCreateFolder: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-[rgba(0,0,0,0.7)]"
      onClick={onClose}
    >
      <div
        className="w-[90%] max-w-[420px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h3 className="m-0 text-[18px] font-semibold text-[var(--text-primary)]">
            Create Bookmark Group
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
          >
            <RailIcon name="close" size={18} color={RAIL_TEXT_MUTED} />
          </button>
        </div>
        <label className="mb-2 block text-[13px] font-medium text-[var(--text-muted)]">
          Group Name
        </label>
        <input
          type="text"
          value={groupName}
          onChange={(event) => onGroupNameChange(event.target.value)}
          placeholder="Enter bookmark group name"
          autoFocus
          className="mb-5 w-full rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-[10px] text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
        />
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
            onClick={onCreateFolder}
            className="rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-medium text-white hover:brightness-110"
          >
            Create Group
          </button>
        </div>
      </div>
    </div>
  );
}
