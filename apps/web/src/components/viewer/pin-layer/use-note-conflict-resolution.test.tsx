// @vitest-environment jsdom

import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpsertNodeNotesResult } from "@/app/actions/node-actions";
import { NoteConflictBanner } from "./note-conflict-banner";
import {
  resetNoteSyncState,
  setNoteConflict,
} from "./note-conflict-store";
import { useNoteConflictResolution } from "./use-note-conflict-resolution";

function seedConflict(key: string, draftText: string) {
  setNoteConflict({
    key,
    serverText: `${key} server`,
    serverVersion: 2,
    serverUpdatedAt: "2026-12-12T10:00:00Z",
    draftText,
    reason: "Notes changed in another session.",
  });
}

function Harness({
  draftStorageKey,
  saveNote,
}: {
  draftStorageKey: string;
  saveNote: (args: {
    text: string;
    expectedVersion: number;
  }) => Promise<UpsertNodeNotesResult>;
}) {
  const [content, setContent] = useState<string | null>(null);
  const {
    conflict,
    resolvingConflict,
    conflictActionError,
    handleSaveMyDraft,
  } = useNoteConflictResolution({
    draftStorageKey,
    getCurrentContent: () => content,
    setContent,
    onOptimistic: setContent,
    saveNote,
    cancelPendingDebounce: () => undefined,
  });

  return (
    <div>
      {conflict ? (
        <NoteConflictBanner
          conflict={conflict}
          busy={resolvingConflict}
          error={conflictActionError}
          onKeepBoth={() => undefined}
          onSaveMyDraft={handleSaveMyDraft}
          onDiscardMyDraft={() => undefined}
        />
      ) : null}
    </div>
  );
}

describe("useNoteConflictResolution node change", () => {
  const pendingResolvers: Array<(result: UpsertNodeNotesResult) => void> = [];

  beforeEach(() => {
    window.localStorage.clear();
    resetNoteSyncState();
    pendingResolvers.length = 0;
  });

  afterEach(async () => {
    for (const resolve of pendingResolvers) {
      resolve({ ok: true, updatedAt: "now", version: 3 });
    }
    pendingResolvers.length = 0;
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    cleanup();
    window.localStorage.clear();
    resetNoteSyncState();
  });

  it("does not keep the previous Node's busy state or drop the next Node's conflict action", async () => {
    const saveNote = vi.fn(
      () =>
        new Promise<UpsertNodeNotesResult>((resolve) => {
          pendingResolvers.push(resolve);
        }),
    );

    seedConflict("notes:a", "draft a");
    seedConflict("notes:b", "draft b");

    const { rerender } = render(
      <Harness draftStorageKey="notes:a" saveNote={saveNote} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save my draft" }));
    expect(screen.getByRole("button", { name: "Saving…" })).toBeTruthy();
    await waitFor(() => expect(saveNote).toHaveBeenCalledTimes(1));

    const finishFirst = pendingResolvers.shift();
    rerender(<Harness draftStorageKey="notes:b" saveNote={saveNote} />);
    expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
    expect(screen.getByRole("button", { name: "Save my draft" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save my draft" }));
    await waitFor(() => expect(saveNote).toHaveBeenCalledTimes(2));
    expect(saveNote).toHaveBeenLastCalledWith({
      text: "draft b",
      expectedVersion: 2,
    });

    await act(async () => {
      finishFirst?.({ ok: false, reason: "Couldn’t save right now." });
      await Promise.resolve();
    });
    expect(screen.queryByTestId("note-conflict-error")).toBeNull();
    expect(screen.getByRole("button", { name: "Saving…" })).toBeTruthy();
  });

  it("does not show the previous Node's conflict save error on the next Node", async () => {
    const saveNote = vi.fn(async (): Promise<UpsertNodeNotesResult> => {
      throw new Error("Failed to fetch");
    });

    seedConflict("notes:a", "draft a");
    seedConflict("notes:b", "draft b");

    const { rerender } = render(
      <Harness draftStorageKey="notes:a" saveNote={saveNote} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save my draft" }));
    await waitFor(() => {
      expect(screen.getByTestId("note-conflict-error")).toBeTruthy();
    });

    rerender(<Harness draftStorageKey="notes:b" saveNote={saveNote} />);
    expect(screen.queryByTestId("note-conflict-error")).toBeNull();
    expect(screen.getByRole("button", { name: "Save my draft" })).toBeTruthy();
  });
});
