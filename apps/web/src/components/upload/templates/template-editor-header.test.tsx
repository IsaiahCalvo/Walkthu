// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TemplateEditorHeader } from "./template-editor-header";
import type { NodeTypeRecord, TemplateRecord } from "@/lib/walkthroughs";

function nodeType(id: string, name: string): NodeTypeRecord {
  return {
    id,
    template_id: "template-1",
    walkthrough_id: null,
    name,
    color: "#111111",
    fill_color: "#ffffff",
    text_color: "#000000",
    glyph: name.slice(0, 1),
    icon_storage_path: null,
    icon_mode: "inset",
    icon_offset_x: 0,
    icon_offset_y: 0,
    icon_scale: 1,
  };
}

function template(overrides: Partial<TemplateRecord> = {}): TemplateRecord {
  return {
    id: "template-1",
    name: "Electrical",
    description: "Default kit",
    nodeTypes: [nodeType("type-1", "Door"), nodeType("type-2", "Window")],
    ...overrides,
  };
}

describe("TemplateEditorHeader", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders template title, description, and category count", () => {
    render(
      <TemplateEditorHeader
        template={template()}
        renaming={false}
        renameDraft=""
        onRenameDraftChange={vi.fn()}
        onStartRename={vi.fn()}
        onCommitRename={vi.fn()}
        onCancelRename={vi.fn()}
      />,
    );

    expect(screen.getByText("Electrical")).toBeTruthy();
    expect(screen.getByText("Default kit")).toBeTruthy();
    expect(screen.getByText("2 categories")).toBeTruthy();
  });

  it("starts rename from the title double-click", () => {
    const onStartRename = vi.fn();
    render(
      <TemplateEditorHeader
        template={template()}
        renaming={false}
        renameDraft=""
        onRenameDraftChange={vi.fn()}
        onStartRename={onStartRename}
        onCommitRename={vi.fn()}
        onCancelRename={vi.fn()}
      />,
    );

    fireEvent.doubleClick(screen.getByText("Electrical"));

    expect(onStartRename).toHaveBeenCalledTimes(1);
  });

  it("edits, commits, and cancels rename drafts", () => {
    const onRenameDraftChange = vi.fn();
    const onCommitRename = vi.fn();
    const onCancelRename = vi.fn();
    const { rerender } = render(
      <TemplateEditorHeader
        template={template()}
        renaming
        renameDraft="Electrical"
        onRenameDraftChange={onRenameDraftChange}
        onStartRename={vi.fn()}
        onCommitRename={onCommitRename}
        onCancelRename={onCancelRename}
      />,
    );

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Lighting" },
    });
    expect(onRenameDraftChange).toHaveBeenCalledWith("Lighting");

    rerender(
      <TemplateEditorHeader
        template={template()}
        renaming
        renameDraft="Lighting"
        onRenameDraftChange={onRenameDraftChange}
        onStartRename={vi.fn()}
        onCommitRename={onCommitRename}
        onCancelRename={onCancelRename}
      />,
    );
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(onCommitRename).toHaveBeenCalledWith("Lighting");

    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(onCancelRename).toHaveBeenCalledTimes(1);
  });

  it("wraps a long name on a phone and keeps a blank or too-long rename open with its reason (KAL-933)", () => {
    const onCommitRename = vi.fn();
    const { rerender } = render(
      <TemplateEditorHeader
        template={template({ name: "Lobby kit" })}
        renaming={false}
        renameDraft=""
        phone
        onRenameDraftChange={vi.fn()}
        onStartRename={vi.fn()}
        onCommitRename={onCommitRename}
        onCancelRename={vi.fn()}
      />,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "Lobby kit" });
    expect(heading.className).toContain("whitespace-normal");
    expect(heading.className).not.toContain("truncate");

    rerender(
      <TemplateEditorHeader
        template={template({ name: "Lobby kit" })}
        renaming
        renameDraft="   "
        phone
        renameProblem={(draft) => (draft.trim() ? null : "Can\u2019t be empty \u2014 type a name.")}
        onRenameDraftChange={vi.fn()}
        onStartRename={vi.fn()}
        onCommitRename={onCommitRename}
        onCancelRename={vi.fn()}
      />,
    );
    const field = screen.getByRole("textbox", { name: "Template name" });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.blur(field);
    expect(onCommitRename).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("Can\u2019t be empty \u2014 type a name.");
    expect(field.getAttribute("aria-invalid")).toBe("true");
  });

  it("wraps long template names on narrow screens and exposes full name in data-tip tooltip without native title (#467)", () => {
    const longName = "Retest 349 Nightly Template";
    render(
      <TemplateEditorHeader
        template={template({ name: longName })}
        renaming={false}
        renameDraft=""
        onRenameDraftChange={vi.fn()}
        onStartRename={vi.fn()}
        onCommitRename={vi.fn()}
        onCancelRename={vi.fn()}
      />,
    );

    const heading = screen.getByRole("heading", { level: 2, name: longName });
    // The desktop cuts a long name; the phone layout (useHomePhone, passed as
    // phone) wraps it instead.
    expect(heading.className).toContain("truncate");
    expect(heading.getAttribute("data-tip")).toBe(`${longName} — Double-click to rename`);
    expect(heading.getAttribute("title")).toBeNull();

    const renameButton = screen.getByRole("button", { name: "Rename template" });
    expect(renameButton.getAttribute("data-tip")).toBe("Rename template");
    expect(renameButton.getAttribute("title")).toBeNull();
    expect(renameButton.className).toContain("pointer-coarse:min-h-[44px]");
    expect(renameButton.className).toContain("pointer-coarse:min-w-[44px]");
    expect(renameButton.className).toContain("max-md:min-h-[44px]");
    expect(renameButton.className).toContain("max-md:min-w-[44px]");
  });

  it("does not silently truncate long template names and warns over 80 chars (#523)", () => {
    const longDraft = "A".repeat(200);
    render(
      <TemplateEditorHeader
        template={template()}
        renaming
        renameDraft={longDraft}
        onRenameDraftChange={vi.fn()}
        onStartRename={vi.fn()}
        onCommitRename={vi.fn()}
        onCancelRename={vi.fn()}
      />,
    );

    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.getAttribute("maxLength")).toBeNull();
    expect(input.value).toBe(longDraft);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("status").textContent).toContain("200/80");
  });
});
