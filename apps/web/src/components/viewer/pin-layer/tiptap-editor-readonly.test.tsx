// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerModeProvider } from "../viewer-mode";
import { TipTapEditor } from "./tiptap-editor";

const editorOptions = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@tiptap/react", async importOriginal => {
  const original = await importOriginal<typeof import("@tiptap/react")>();
  return { ...original, useEditor: (options: Record<string, unknown>) => {
    editorOptions.current = options;
    return { isDestroyed: false, isEditable: Boolean(options.editable), setEditable: vi.fn(), getJSON: () => ({ type: "doc" }), commands: { setContent: vi.fn() } };
  }, EditorContent: () => <div>Saved note</div> };
});
vi.mock("./tiptap-toolbar", () => ({ TipTapToolbar: () => <div>Editing tools</div> }));
afterEach(cleanup);

describe("TipTap readonly shares", () => {
  it("shows saved content without edit tools or normalization callbacks", () => {
    const onChange = vi.fn();
    render(<ViewerModeProvider value={{ mode: "readonly" }}><TipTapEditor content={null} placeholder="Notes" density="full" onChange={onChange} /></ViewerModeProvider>);
    expect(editorOptions.current.editable).toBe(false);
    expect(screen.getByText("Saved note")).toBeTruthy();
    expect(screen.queryByText("Editing tools")).toBeNull();
    act(() => (editorOptions.current.onUpdate as (value: object) => void)({ editor: { isEditable: true, getJSON: () => ({ type: "doc" }) } }));
    expect(onChange).not.toHaveBeenCalled();
  });
  it("keeps edit callbacks and editing tools in owner mode", () => {
    const onChange = vi.fn();
    render(<TipTapEditor content={null} placeholder="Notes" density="full" onChange={onChange} />);
    expect(editorOptions.current.editable).toBe(true);
    expect(screen.getByText("Editing tools")).toBeTruthy();
    act(() => (editorOptions.current.onUpdate as (value: object) => void)({ editor: { isEditable: true, getJSON: () => ({ type: "doc" }) } }));
    expect(onChange).toHaveBeenCalledWith('{"type":"doc"}');
  });
});
