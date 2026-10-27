// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NotesMediaUpload } from "./notes-media-client";
import { NotesAttachmentButton } from "./notes-attachment-button";

vi.mock("@/app/actions/notes-media-actions", () => ({
  createNotesMediaUploadAction: vi.fn(), finalizeNotesMediaUploadAction: vi.fn(), getNotesMediaReadUrlAction: vi.fn(),
}));
vi.mock("@/app/actions/media-actions", () => ({ deleteMediaAction: vi.fn() }));

const file = (name: string) => new File(["sound"], name, { type: "audio/wav" });
const uploaded = (file: File, discard = vi.fn(async () => {})): NotesMediaUpload => ({
  reference: { sourceId: "walkthru-media:33333333-3333-4333-8333-333333333333", name: file.name, type: file.type, size: file.size }, file, discard,
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(complete => { resolve = complete; });
  return { promise, resolve };
}
function select(files: File[]) {
  fireEvent.click(screen.getByRole("button", { name: "Attach image, video or audio" }));
  fireEvent.change(screen.getByLabelText("Choose Notes attachments"), { target: { files } });
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Notes attachment disclosure", () => {
  it("uploads sequentially and retries only original files that have not been inserted", async () => {
    const first = file("one.wav"), second = file("two.wav"), third = file("three.wav");
    const firstResult = uploaded(first), secondResult = uploaded(second), thirdResult = uploaded(third);
    const upload = vi.fn().mockResolvedValueOnce(firstResult).mockRejectedValueOnce(new Error("Connection interrupted."))
      .mockResolvedValueOnce(secondResult).mockResolvedValueOnce(thirdResult);
    const insert = vi.fn(() => true), busy = vi.fn();
    render(<NotesAttachmentButton uploadMedia={upload} onInsert={insert} active onBusyChange={busy} />);
    select([first, second, third]);
    await within(screen.getByRole("dialog", { name: "Notes attachments" })).findByText("Connection interrupted.");
    expect(insert).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls.map(call => call[0])).toEqual([first, second]);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(3));
    expect(upload.mock.calls.map(call => call[0])).toEqual([first, second, second, third]);
    expect(busy.mock.calls.map(call => call[0])).toEqual([true, false, true, false]);
    expect(firstResult.discard).not.toHaveBeenCalled(); expect(secondResult.discard).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Notes attachments" })).toBeNull();
  });

  it("discards a freshly finalized upload if the canvas refuses insertion and keeps it available for retry", async () => {
    const original = file("voice.wav"), result = uploaded(original);
    const upload = vi.fn().mockResolvedValue(result);
    const insert = vi.fn(() => false);
    render(<NotesAttachmentButton uploadMedia={upload} onInsert={insert} active />);
    select([original]);
    await within(screen.getByRole("dialog", { name: "Notes attachments" })).findByText("The canvas is not ready. Retry when this note is open.");
    expect(result.discard).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("aborts when hidden and discards a late result before it can insert into another note", async () => {
    const original = file("voice.wav"), result = uploaded(original), pending = deferred<NotesMediaUpload>();
    let signal!: AbortSignal;
    const upload = vi.fn((_file: File, uploadSignal: AbortSignal) => { signal = uploadSignal; return pending.promise; });
    const insert = vi.fn(() => true), busy = vi.fn();
    const { rerender } = render(<NotesAttachmentButton uploadMedia={upload} onInsert={insert} active onBusyChange={busy} />);
    select([original]);
    expect(signal.aborted).toBe(false);
    rerender(<NotesAttachmentButton uploadMedia={upload} onInsert={insert} active={false} onBusyChange={busy} />);
    expect(signal.aborted).toBe(true);
    await act(async () => { pending.resolve(result); });
    expect(result.discard).toHaveBeenCalledOnce(); expect(insert).not.toHaveBeenCalled();
    expect(busy).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("dialog", { name: "Notes attachments" })).toBeNull();
  });

  it("aborts on unmount and cleans an owned upload that finishes after removal", async () => {
    const original = file("voice.wav"), result = uploaded(original), pending = deferred<NotesMediaUpload>();
    let signal!: AbortSignal;
    const upload = vi.fn((_file: File, uploadSignal: AbortSignal) => { signal = uploadSignal; return pending.promise; });
    const insert = vi.fn(() => true);
    const { unmount } = render(<NotesAttachmentButton uploadMedia={upload} onInsert={insert} active />);
    select([original]); unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => { pending.resolve(result); });
    expect(result.discard).toHaveBeenCalledOnce(); expect(insert).not.toHaveBeenCalled();
  });

  it("keeps cancelable uploads busy until the transport settles", async () => {
    const pending = deferred<NotesMediaUpload>(), original = file("voice.wav"), result = uploaded(original);
    const upload = vi.fn((_file: File, _signal: AbortSignal, progress?: (percent: number) => void) => {
      progress?.(50); return pending.promise;
    });
    const insert = vi.fn(() => true), busy = vi.fn();
    render(<NotesAttachmentButton uploadMedia={upload} onInsert={insert} active onBusyChange={busy} />);
    select([original]);
    expect(screen.getByText("Uploading… 50%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(busy).toHaveBeenCalledExactlyOnceWith(true);
    await act(async () => { pending.resolve(result); });
    expect(busy).toHaveBeenLastCalledWith(false); expect(result.discard).toHaveBeenCalledOnce();
    expect(insert).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("closes the disclosure before editor Escape handlers and restores trigger focus", () => {
    const upload = vi.fn(), escaped = vi.fn();
    render(<div onKeyDown={escaped}><NotesAttachmentButton uploadMedia={upload} onInsert={() => true} active /></div>);
    const trigger = screen.getByRole("button", { name: "Attach image, video or audio" });
    fireEvent.click(trigger);
    const choose = screen.getByRole("button", { name: "Choose files" });
    choose.focus(); fireEvent.keyDown(choose, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Notes attachments" })).toBeNull();
    expect(document.activeElement).toBe(trigger); expect(escaped).not.toHaveBeenCalled();
  });

  it("rejects selections above 20 and cannot upload without editable authority", () => {
    const upload = vi.fn();
    const { rerender } = render(<NotesAttachmentButton uploadMedia={upload} onInsert={() => true} active />);
    select(Array.from({ length: 21 }, (_, index) => file(`${index}.wav`)));
    expect(within(screen.getByRole("dialog", { name: "Notes attachments" })).getByText("Choose up to 20 files at a time.")).toBeTruthy(); expect(upload).not.toHaveBeenCalled();
    rerender(<NotesAttachmentButton onInsert={() => true} active />);
    expect((screen.getByRole("button", { name: "Attach image, video or audio" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
