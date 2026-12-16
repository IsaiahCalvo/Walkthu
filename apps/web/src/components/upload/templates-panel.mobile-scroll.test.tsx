// @vitest-environment jsdom
// KAL-933: the phone's Templates page is Survey's list → detail
// (mobileTemplateOpen), not the desktop's stacked cards with a scroll hack
// (#404 scrolled the editor into view under the full list).

import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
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
import { stubPhoneMedia } from "@/test/phone-media";
import { backLayerCount, resetBackLayersForTests } from "@/lib/back-layer";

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

/** A phone is the suite's one phone rule (lib/phone-layout.ts). */
function stubMatchMedia(phone: boolean) {
  stubPhoneMedia(phone);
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
    resetBackLayersForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([false, true])("opens the requested editor once and preserves unrelated query parameters (hydrate %s)", async (hydrate) => {
    stubMatchMedia(true);
    window.history.replaceState(null, "", "/?section=templates&template=tpl-2&keep=yes#editor");
    try {
      const panel = <TemplatesPanel templates={templates} />;
      const container = document.body.appendChild(document.createElement("div"));
      if (hydrate) container.innerHTML = renderToString(panel);
      render(panel, { container, hydrate });
      expect(await screen.findByRole("heading", { level: 2, name: templates[1]!.name })).toBeTruthy();
      expect(window.location.search + window.location.hash).toBe("?section=templates&keep=yes#editor");
      fireEvent.click(screen.getByRole("button", { name: "Back to Templates" }));
      await flush();
      fireEvent.click(screen.getByRole("button", { name: /^South Amboy QA Template/ }));
      expect(screen.getByRole("heading", { level: 2, name: templates[0]!.name })).toBeTruthy();
      expect(mockCreateTemplateAction).not.toHaveBeenCalled();
    } finally { window.history.replaceState(null, "", "/"); }
  });

  it("reports unavailable template ids from another account instead of claiming the first row was requested", async () => {
    window.history.replaceState(null, "", "/?section=templates&template=not-visible");
    try {
      render(<TemplatesPanel templates={templates} />);
      expect(await screen.findByText(/That template is unavailable/)).toBeTruthy();
      expect(mockCreateTemplateAction).not.toHaveBeenCalled();
    } finally { window.history.replaceState(null, "", "/"); }
  });

  it("matches Categories in any template and keeps the open editor in place", () => {
    stubMatchMedia(false);
    const phones = makeTemplate("phones", "VoIP");
    phones.nodeTypes[0]!.name = "Desk phone";
    render(<TemplatesPanel templates={[phones, ...templates]} />);
    const list = screen.getByRole("complementary", { name: "Template list" });
    fireEvent.change(screen.getByPlaceholderText("Search templates"), { target: { value: " CAMERA  " } });
    expect(list.textContent).toContain("Pass99 Template QA");
    expect(list.textContent).not.toContain("VoIP");
    expect(screen.getByText(/2 of 3 templates/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "VoIP" })).toBeTruthy();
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
    // Section head: Select and Add are icons with names (Survey's section head).
    expect(within(editor).getByRole("button", { name: "Select" }).textContent).toBe("");
    expect(within(editor).getByRole("button", { name: "Add category" }).textContent).toBe("");
    // The way back and the template's own count sit in the page head, where
    // Survey's phone puts them, and its search looks inside the template.
    const head = screen.getByRole("banner");
    const back = within(head).getByRole("button", { name: "Back to Templates" });
    expect(within(head).getByText("1 category")).toBeTruthy();
    expect(within(head).queryByRole("heading", { name: "Templates" })).toBeNull();
    expect(document.activeElement).toBe(back);
    expect(screen.queryByPlaceholderText("Search templates")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Search template"), { target: { value: "zzz" } });
    expect(within(editor).getByText("No categories match your search.")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search template"), { target: { value: "cam" } });
    expect(categoryTile("Camera")).toBeTruthy();
    // A searched list can't be reordered.
    expect(within(editor).queryByRole("button", { name: "Drag Camera" })).toBeNull();

    fireEvent.click(back);
    await flush();

    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("list");
    expect(screen.queryByTestId("template-editor-section")).toBeNull();
    // Focus goes back to the row that was opened.
    expect(document.activeElement?.getAttribute("data-template-row")).toBe("tpl-2");
  });

  it("goes back to the list from an open template on the system Back, the sheet first", async () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /^Pass99 Template QA/ }));
    await flush();
    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("template");
    expect(backLayerCount()).toBe(1);
    fireEvent.click(categoryTile("Camera"));
    await flush();
    expect(backLayerCount()).toBe(2);

    const back = async () => {
      await act(async () => {
        window.history.back();
        await new Promise((resolve) => setTimeout(resolve, 60));
      });
    };
    // The sheet closes first; the template stays open.
    await back();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Node look" })).toBeNull());
    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("template");
    // Then Back returns to the list.
    await back();
    await waitFor(() => expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("list"));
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
    // Nothing changed yet: Save says so on a tap (a finger never sees a hover chip).
    expect(saves[0].getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(saves[0]);
    expect(within(sheet).getByRole("status").textContent).toMatch(/Nothing to save yet/);
    expect(saves[0].getAttribute("aria-describedby")).toBe("node-look-save-hint");
    // The suite's one phone sheet (components/phone-sheet): Survey's grab
    // handle, a drag or flick to close, the backdrop, the keyboard-safe
    // stand, and Back closes it first (KAL-931).
    expect(sheet.classList.contains("phone-sheet")).toBe(true);
    expect(sheet.getAttribute("data-size")).toBe("tall");
    expect(within(sheet).getByTestId("node-look-sheet-handle")).toBeTruthy();
    expect(screen.getByTestId("node-look-sheet-backdrop")).toBeTruthy();
    // The open template is one back layer, the sheet one more on top.
    expect(backLayerCount()).toBe(2);
    // Cancel and Save sit in the pinned foot, outside the scrolling body.
    expect(saves[0].closest(".phone-sheet__foot")).toBeTruthy();
    expect(saves[0].closest(".phone-sheet__body")).toBeNull();
    // Focus starts on the close cross.
    await waitFor(() => expect(document.activeElement).toBe(within(sheet).getByRole("button", { name: "Close" })));

    fireEvent.keyDown(sheet, { key: "Escape" });
    // It slides out, then is gone.
    await waitFor(() => expect(sheet.getAttribute("data-phase")).toBe("closing"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Node look" })).toBeNull());
    expect(backLayerCount()).toBe(1);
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

  it("drills in like the phone in a desktop window too narrow for two panes (KAL-931 P5)", async () => {
    stubPhoneMedia(false, { narrowDesk: true });
    render(<TemplatesPanel templates={templates} />);
    await flush();

    const layout = screen.getByTestId("templates-layout");
    expect(layout.getAttribute("data-phone-view")).toBe("list");
    // No fixed 240px list column beside nothing.
    expect(layout.className).toContain("grid-cols-1");
    expect(layout.className).not.toContain("grid-cols-[240px");
    expect(screen.queryByTestId("template-editor-section")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Pass99 Template QA/ }));
    await flush();
    expect(layout.getAttribute("data-phone-view")).toBe("template");
    expect(screen.queryByRole("complementary", { name: "Template list" })).toBeNull();
    expect(screen.getByTestId("template-editor-section")).toBeTruthy();
    // The Node look stays a card on the desk, under the template, not a sheet.
    fireEvent.click(categoryTile("Camera"));
    await flush();
    expect(screen.getByTestId("template-appearance-card")).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: /Node look/ })).toBeNull();

    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Back to Templates" }));
    await flush();
    expect(layout.getAttribute("data-phone-view")).toBe("list");
    expect(screen.getByRole("complementary", { name: "Template list" })).toBeTruthy();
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

    fireEvent.click(screen.getByRole("button", { name: "More actions for Pass99 Template QA" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename…" }));
    await flush();

    expect(screen.getByTestId("templates-layout").getAttribute("data-phone-view")).toBe("template");
    expect(document.activeElement).toBe(screen.getByDisplayValue("Pass99 Template QA"));
  });

  it("slides a row left for the same actions as its menu, and a shared row's Delete says why", async () => {
    stubMatchMedia(true);
    const shared: TemplateRecord = { ...makeTemplate("tpl-co", "Company kit"), owner_id: "boss" };
    render(<TemplatesPanel templates={[...templates, shared]} userId="me" accountPlan="pro" />);
    await flush();

    const swipeLeft = (row: HTMLElement) => {
      const at = (kind: "pointerDown" | "pointerMove" | "pointerUp", time: number, x: number) => {
        const event = createEvent[kind](row, { pointerId: 1, button: 0, clientX: x, clientY: 20 });
        Object.defineProperty(event, "timeStamp", { value: time });
        fireEvent(row, event);
      };
      at("pointerDown", 0, 300);
      at("pointerMove", 100, 290);
      at("pointerMove", 200, 60);
      at("pointerUp", 300, 60);
    };
    const rowOf = (name: string) =>
      screen.getByRole("button", { name: new RegExp(`^${name}`) }).closest("[data-swipe-row]") as HTMLElement;

    swipeLeft(rowOf("Company kit"));
    const blocks = within(rowOf("Company kit")).getByTestId("swipe-actions");
    // Survey's one action a side (KAL-907 round 5): the everyday one on the
    // left, Delete on the right; the short word under each icon, the menu's
    // full phrase as its name.
    expect(within(blocks).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Duplicate",
      "Delete",
    ]);
    expect(within(blocks).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
      "Duplicate",
      "Delete forever\u2026",
    ]);
    fireEvent.click(within(blocks).getByRole("button", { name: "Delete forever\u2026" }));
    expect(screen.getAllByTestId("home-toast").at(-1)?.textContent).toBe(
      "Only the template owner can delete this template.",
    );
  });

  it("gives the Rename template pencil a 44px touch target on phone viewports", async () => {
    stubMatchMedia(true);
    render(<TemplatesPanel templates={templates} />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /^Pass99 Template QA/ }));
    await flush();

    const renameButton = screen.getByRole("button", { name: "Rename template" });
    expect(renameButton.className).toContain("phone:h-11");
    expect(renameButton.className).toContain("phone:w-11");
    expect(renameButton.className).toContain("phone:min-h-[44px]");
    expect(renameButton.className).toContain("phone:min-w-[44px]");
  });
});
