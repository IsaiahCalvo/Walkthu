// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/core";
import { ViewerModeProvider } from "../viewer-mode";
import { TipTapEditor } from "./tiptap-editor";

vi.mock("./tiptap-toolbar", () => ({
  TipTapToolbar: () => <button type="button">Format notes</button>,
}));

const RASTER = "data:image/png;base64,iVBORw0KGgoAAAA=";
const RICH_DOCUMENT = JSON.stringify({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Original bold note", marks: [{ type: "bold" }] }] },
    { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Original table cell" }] }] }] }] },
    { type: "image", attrs: { src: "/original-image.png", alt: "Original image", widthPct: 35, width: 240 } },
    { type: "drawingCanvas", attrs: { dataUrl: RASTER, width: 320, height: 160 } },
  ],
});

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    clearRect: vi.fn(), drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(RASTER);
  vi.stubGlobal("Image", class {
    onload: (() => void) | null = null;
    set src(_value: string) { this.onload?.(); }
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TipTapEditor readonly legacy rendering", () => {
  it.each(["prop", "context"])("preserves formatting, tables, images and drawings while blocking edits through %s", async (source) => {
    const onChange = vi.fn();
    const onFocus = vi.fn();
    const upload = vi.fn().mockResolvedValue(undefined);
    const { container } = render(<ViewerModeProvider value={{ mode: source === "context" ? "readonly" : "edit" }}>
      <TipTapEditor content={RICH_DOCUMENT} placeholder="Legacy notes" density="full" onChange={onChange}
        onFocus={onFocus} focusRequestId={1} imageUploadHandler={upload} readOnly={source === "prop"} />
    </ViewerModeProvider>);
    await waitFor(() => { expect(container.querySelector(".tiptap")).not.toBeNull(); });
    const prose = container.querySelector(".tiptap") as HTMLElement;
    const nativeEditor = (prose as HTMLElement & { editor: Editor }).editor;
    expect(nativeEditor.isEditable).toBe(false);
    expect(nativeEditor.extensionManager.extensions.some((extension) => extension.name === "fileHandler")).toBe(false);
    expect(prose.getAttribute("contenteditable")).toBe("false");
    expect(container.querySelector("strong")?.textContent).toBe("Original bold note");
    expect(container.querySelector("table")?.textContent).toContain("Original table cell");
    expect(container.querySelector('img[src="/original-image.png"]')).not.toBeNull();
    expect(container.querySelector('img[alt="Saved note drawing"]')?.getAttribute("width")).toBe("320");
    expect(screen.queryByRole("button", { name: "Format notes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pen tool" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit image width percent" })).toBeNull();

    await act(async () => {
      nativeEditor.emit("update", { editor: nativeEditor, transaction: nativeEditor.state.tr, appendedTransactions: [] });
      fireEvent.click(prose.parentElement!);
      fireEvent.focus(prose);
      fireEvent.keyDown(prose, { key: "x" });
      fireEvent.paste(prose, { clipboardData: { getData: () => "", files: [new File(["image"], "new.png", { type: "image/png" })] } });
      fireEvent.drop(prose, { dataTransfer: { getData: () => "", files: [new File(["image"], "new.png", { type: "image/png" })] } });
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(onFocus).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect(container.querySelector("strong")?.textContent).toBe("Original bold note");
    expect(HTMLCanvasElement.prototype.toDataURL).not.toHaveBeenCalled();
  });

  it("sets the native editor to readonly and removes mutation controls when context changes", async () => {
    const onChange = vi.fn();
    const content = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Saved note" }] }] });
    const { container, rerender } = render(<ViewerModeProvider value={{ mode: "edit" }}>
      <TipTapEditor content={content} placeholder="Legacy notes" density="full" onChange={onChange} />
    </ViewerModeProvider>);
    await screen.findByRole("button", { name: "Format notes" });
    expect(container.querySelector(".tiptap")?.getAttribute("contenteditable")).toBe("true");
    rerender(<ViewerModeProvider value={{ mode: "readonly" }}>
      <TipTapEditor content={content} placeholder="Legacy notes" density="full" onChange={onChange} focusRequestId={1} />
    </ViewerModeProvider>);
    expect(container.querySelector(".tiptap")?.getAttribute("contenteditable")).toBe("false");
    expect(screen.queryByRole("button", { name: "Format notes" })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("updates custom media controls when the explicit readonly prop changes on the same editor", async () => {
    const onChange = vi.fn();
    const content = JSON.stringify({ type: "doc", content: [{ type: "drawingCanvas", attrs: { dataUrl: RASTER, width: 320, height: 160 } }] });
    const { container, rerender } = render(<TipTapEditor content={content} placeholder="Legacy notes" density="full" onChange={onChange} />);
    await screen.findByRole("button", { name: "Pen tool" });
    rerender(<TipTapEditor content={content} placeholder="Legacy notes" density="full" onChange={onChange} readOnly />);
    await waitFor(() => {
      expect(container.querySelector(".tiptap")?.getAttribute("contenteditable")).toBe("false");
      expect(screen.queryByRole("button", { name: "Pen tool" })).toBeNull();
    });
    expect(container.querySelector('img[alt="Saved note drawing"]')).not.toBeNull();
    rerender(<TipTapEditor content={content} placeholder="Legacy notes" density="full" onChange={onChange} />);
    await screen.findByRole("button", { name: "Pen tool" });
    expect(container.querySelector(".tiptap")?.getAttribute("contenteditable")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
  });
});
