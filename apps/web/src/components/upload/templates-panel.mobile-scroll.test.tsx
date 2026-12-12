// @vitest-environment jsdom
// KAL-933: the phone's Templates page is Survey's list → detail
// (mobileTemplateOpen), not the desktop's stacked cards with a scroll hack
// (#404 scrolled the editor into view under the full list).

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  updateTemplateNodeTypeAction: vi.fn(async () => ({ ok: true })),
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

/** A phone is Home's phone width (home-pointer.ts, max-sm). */
function stubMatchMedia(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("max-width: 639.98px") ? phone : query.includes("min-width: 768px") ? !phone : false,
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

/** A Category tile's own button (not its ⋯ or drag handle). */
function categoryTile(name: string) {
  const tile = screen
    .getAllByRole("button", { name: new RegExp(`${name}$`) })
    .find((button) => !button.hasAttribute("aria-label"));
  if (!tile) throw new Error(`No tile for ${name}`);
  return tile;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("TemplatesPanel on a phone: list, then one template (KAL-933)", () => {
  beforeEach(() => {
    mockCreateTemplateAction.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the template list alone, and a tapped template full width with a way back", async () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);
    await flush();

    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("list");
    expect(screen.getByRole("complementary", { name: "Template list" })).toBeTruthy();
    expect(screen.queryByTestId("template-editor-section")).toBeNull();
    // No third card on a phone: the Node look opens as a sheet instead.
    expect(screen.queryByTestId("template-appearance-card")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Pass99 Template QA/ }));
    await flush();

    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("template");
    expect(screen.queryByRole("complementary", { name: "Template list" })).toBeNull();
    const editor = screen.getByTestId("template-editor-section");
    expect(within(editor).getByRole("heading", { level: 2, name: "Pass99 Template QA" })).toBeTruthy();
    // The one card's count line sits under the title.
    expect(within(editor).getByText("1 category")).toBeTruthy();
    // Section head: Select and Add are icons with names.
    expect(within(editor).getByRole("button", { name: "Select" }).textContent).toBe("");
    expect(within(editor).getByRole("button", { name: "Add category" }).textContent).toBe("");
    const back = within(editor).getByRole("button", { name: "Templates" });
    expect(document.activeElement).toBe(back);
    // The page head's search has no list to search here.
    expect(screen.queryByPlaceholderText("Search templates")).toBeNull();

    fireEvent.click(back);
    await flush();

    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("list");
    expect(screen.queryByTestId("template-editor-section")).toBeNull();
    // Focus goes back to the row that was opened.
    expect(document.activeElement?.getAttribute("data-template-row")).toBe("tpl-2");
  });

  it("opens a tapped Category's Node look as a sheet with Cancel and Save at its foot", async () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /^Pass99 Template QA/ }));
    await flush();

    fireEvent.click(categoryTile("Camera"));
    await flush();

    const sheet = screen.getByRole("dialog", { name: "Node look" });
    expect(sheet.getAttribute("aria-modal")).toBe("true");
    expect(within(sheet).getAllByText("Camera").length).toBeGreaterThan(0);
    expect(within(sheet).getByRole("button", { name: "Cancel" })).toBeTruthy();
    const saves = within(sheet).getAllByRole("button", { name: "Save" });
    // The look's own Cancel and Save are hidden in the sheet: one pair only.
    expect(saves).toHaveLength(1);
    // Nothing changed yet.
    expect((saves[0] as HTMLButtonElement).disabled).toBe(true);
    // Focus starts on the close cross.
    expect(document.activeElement).toBe(within(sheet).getByRole("button", { name: "Close" }));

    fireEvent.keyDown(sheet, { key: "Escape" });
    await flush();
    expect(screen.queryByRole("dialog", { name: "Node look" })).toBeNull();
  });

  it("opens a new template at once after it is made", async () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);
    await flush();

    fireEvent.click(screen.getByRole("button", { name: /New template/ }));
    fireEvent.change(screen.getByPlaceholderText(/Lighting plan/i), {
      target: { value: "Phone New QA Template" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("template");
    });
    expect(
      screen.getByRole("heading", { level: 2, name: "Phone New QA Template" }),
    ).toBeTruthy();
  });

  it("keeps the list, the template and its Node look side by side on a desktop", async () => {
    stubMatchMedia(false);
    render(<TemplatesPanel templates={templates} />);
    await flush();

    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Pass99 Template QA/ }));
    await flush();

    expect(screen.getByRole("complementary", { name: "Template list" })).toBeTruthy();
    expect(screen.getByTestId("template-editor-section")).toBeTruthy();
    expect(screen.getByTestId("template-appearance-card")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Templates" })).toBeNull();
    fireEvent.click(categoryTile("Camera"));
    expect(screen.queryByRole("dialog", { name: "Node look" })).toBeNull();
  });

  it("Rename… from a row's menu opens the template with its name ready to type", async () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);
    await flush();

    fireEvent.click(screen.getByRole("button", { name: "More for Pass99 Template QA" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename…" }));
    await flush();

    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("template");
    expect(document.activeElement).toBe(screen.getByDisplayValue("Pass99 Template QA"));
  });

  it("gives the Rename template pencil a 44px touch target on phone viewports", async () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /^Pass99 Template QA/ }));
    await flush();

    const renameButton = screen.getByRole("button", { name: "Rename template" });
    expect(renameButton.className).toContain("max-md:h-11");
    expect(renameButton.className).toContain("max-md:w-11");
    expect(renameButton.className).toContain("max-md:min-h-[44px]");
    expect(renameButton.className).toContain("max-md:min-w-[44px]");
  });
});
