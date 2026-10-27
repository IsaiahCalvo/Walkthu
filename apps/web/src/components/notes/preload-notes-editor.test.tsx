// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createElement } from "react";

beforeEach(() => {vi.resetModules();});
afterEach(() => {cleanup();vi.doUnmock("./notes-editor");vi.doUnmock("./load-notes-engine");});

it("starts native code alongside the pending React chunk and reuses the resolved component on remount", async () => {
  let complete!: (editorModule: {NotesEditor: typeof Editor}) => void;
  const Editor = () => createElement("div", {}, "Usable fixture editor");
  const editorModule = new Promise<{NotesEditor: typeof Editor}>(resolve => {complete = resolve;});
  vi.doMock("./notes-editor", () => editorModule);
  const native = vi.fn(async () => ({create: vi.fn()}));
  vi.doMock("./load-notes-engine", () => ({loadNotesEngine: native}));
  const {preloadNotesEditor, loadNotesEditor} = await import("./preload-notes-editor");
  const preload = preloadNotesEditor();
  expect(native).toHaveBeenCalledTimes(1);
  expect(loadNotesEditor()).toBe(loadNotesEditor());
  complete({NotesEditor: Editor});
  await preload;
  const {DeferredNotesEditor} = await import("./deferred-notes-editor");
  const props = {content: null, onChange: vi.fn(), placeholder: "Fixture notes", density: "full" as const};
  const first = render(<DeferredNotesEditor {...props} />);
  expect(screen.getByText("Usable fixture editor")).toBeVisible();
  expect(screen.queryByLabelText("Loading Notes")).toBeNull();
  first.unmount();
  render(<DeferredNotesEditor {...props} />);
  expect(screen.getByText("Usable fixture editor")).toBeVisible();
  expect(screen.queryByLabelText("Loading Notes")).toBeNull();
});

it("does not poison the React cache when native CSS/code needs a retry", async () => {
  const Editor = () => null;
  vi.doMock("./notes-editor", () => ({NotesEditor: Editor}));
  const native = vi.fn().mockRejectedValueOnce(new Error("CSS failed")).mockResolvedValueOnce({create: vi.fn()});
  vi.doMock("./load-notes-engine", () => ({loadNotesEngine: native}));
  const {preloadNotesEditor, loadNotesEditor} = await import("./preload-notes-editor");
  await expect(preloadNotesEditor()).rejects.toThrow("CSS failed");
  await expect(preloadNotesEditor()).resolves.toBeUndefined();
  expect(await loadNotesEditor()).toBe(Editor);
  expect(native).toHaveBeenCalledTimes(2);
});
