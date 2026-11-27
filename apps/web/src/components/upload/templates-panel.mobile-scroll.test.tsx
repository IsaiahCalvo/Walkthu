// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TemplateRecord } from "@/lib/walkthroughs";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/app/actions/template-library-actions", () => ({
  acceptCategoryShareAction: vi.fn(),
  acceptTemplateShareAction: vi.fn(),
  copyOrMoveCategoriesAction: vi.fn(),
  deleteCategoriesAction: vi.fn(),
  deleteTemplatesAction: vi.fn(),
  duplicateCategoriesAction: vi.fn(),
  duplicateTemplatesAction: vi.fn(),
  listIncomingTemplateSharesAction: vi.fn(async () => ({ ok: true, shares: [] })),
  reorderCategoriesAction: vi.fn(),
  shareCategoriesAction: vi.fn(),
  shareTemplatesAction: vi.fn(),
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

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("max-width: 1023px") ? matches : false,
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
