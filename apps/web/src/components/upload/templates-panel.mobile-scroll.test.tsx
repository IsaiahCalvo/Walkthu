// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TemplateRecord } from "@/lib/walkthroughs";

const mockCreateTemplateAction = vi.fn(async (..._args: unknown[]) => ({
  ok: true as const,
  templateId: "tpl-new",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/app/actions/template-actions", () => ({
  acceptTemplateLibraryShareAction: vi.fn(),
  copyTemplateNodeTypesAction: vi.fn(),
  createTemplateAction: (...args: unknown[]) => mockCreateTemplateAction(...args),
  createTemplateNodeTypeAction: vi.fn(),
  deleteTemplateNodeTypesAction: vi.fn(),
  deleteTemplatesAction: vi.fn(),
  duplicateTemplateNodeTypesAction: vi.fn(),
  duplicateTemplatesAction: vi.fn(),
  listTemplateLibrarySharesAction: vi.fn(async () => ({ ok: true, shares: [] })),
  moveTemplateNodeTypesAction: vi.fn(),
  reorderTemplateNodeTypesAction: vi.fn(),
  shareTemplateLibraryItemAction: vi.fn(),
  updateTemplateAction: vi.fn(),
  updateTemplateNodeTypeAction: vi.fn(),
}));

import { TemplatesPanel } from "./templates-panel";

function makeTemplate(id: string, name: string): TemplateRecord {
  return {
    id,
    name,
    description: null,
    nodeTypes: [
      {
        id: `${id}-type-1`,
        template_id: id,
        walkthrough_id: null,
        name: "Camera",
        color: "#2563eb",
        fill_color: "#ffffff",
        text_color: "#111111",
        glyph: "C",
        icon_storage_path: null,
        iconSignedUrl: null,
        icon_mode: "inset",
        icon_offset_x: 0,
        icon_offset_y: 0,
        icon_scale: 1,
        sort_order: 0,
      },
    ],
  };
}

const templates: TemplateRecord[] = [
  makeTemplate("tpl-1", "South Amboy QA Template"),
  makeTemplate("tpl-2", "Pass99 Template QA"),
];

function stubMatchMedia(matches: boolean, reducedMotion = false) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("max-width: 1023px")
        ? matches
        : query.includes("prefers-reduced-motion: reduce")
          ? reducedMotion
          : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

describe("TemplatesPanel phone editor scroll & touch targets", () => {
  beforeEach(() => {
    mockCreateTemplateAction.mockClear();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("scrolls the template editor smoothly into view on phone viewports when a template is tapped", () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);

    const editor = screen.getByTestId("template-editor-section");
    const scrollIntoView = vi.fn();
    editor.scrollIntoView = scrollIntoView;

    fireEvent.click(screen.getByRole("button", { name: /Pass99 Template QA/ }));

    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
    expect(
      screen.getByRole("heading", { level: 2, name: "Pass99 Template QA" }),
    ).toBeTruthy();
  });

  it("uses instant scroll when prefers-reduced-motion is enabled on phone viewports", () => {
    stubMatchMedia(true, true);
    render(<TemplatesPanel templates={templates} />);

    const editor = screen.getByTestId("template-editor-section");
    const scrollIntoView = vi.fn();
    editor.scrollIntoView = scrollIntoView;

    fireEvent.click(screen.getByRole("button", { name: /Pass99 Template QA/ }));

    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "auto",
      block: "start",
    });
  });

  it("scrolls the editor into view on phone viewports when a new template is created (#404)", async () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);

    const editor = screen.getByTestId("template-editor-section");
    const scrollIntoView = vi.fn();
    editor.scrollIntoView = scrollIntoView;

    fireEvent.click(screen.getByRole("button", { name: /New template/ }));
    fireEvent.change(screen.getByPlaceholderText(/Lighting plan/i), {
      target: { value: "Phone New QA Template" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: "smooth",
        block: "start",
      });
    });
    expect(
      screen.getByRole("heading", { level: 2, name: "Phone New QA Template" }),
    ).toBeTruthy();
  });

  it("does not scroll the editor on desktop viewports where list and editor sit side by side", () => {
    stubMatchMedia(false);
    render(<TemplatesPanel templates={templates} />);

    const editor = screen.getByTestId("template-editor-section");
    const scrollIntoView = vi.fn();
    editor.scrollIntoView = scrollIntoView;

    fireEvent.click(screen.getByRole("button", { name: /Pass99 Template QA/ }));

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("gives the Rename template pencil a 44px touch target on phone viewports", () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);

    const renameButton = screen.getByRole("button", { name: "Rename template" });
    expect(renameButton.className).toContain("max-md:h-11");
    expect(renameButton.className).toContain("max-md:w-11");
    expect(renameButton.className).toContain("max-md:min-h-[44px]");
    expect(renameButton.className).toContain("max-md:min-w-[44px]");
  });
});
