// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { StrokeLayer } from "./stroke-layer";

const createAnnotationAction = vi.fn();
const mutateSavedAnnotationsAction = vi.fn();

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: (...args: unknown[]) => mutateSavedAnnotationsAction(...args),
}));

const TEXT_ID = "11111111-1111-4111-8111-000000000575";
const LOCKED_TEXT_ID = "22222222-2222-4222-8222-000000000575";
const STAMP_ID = "33333333-3333-4333-8333-000000000575";
const RECT_ID = "44444444-4444-4444-8444-000000000575";

const BOX_RING = [
  { xPct: 0.14, yPct: 0.18 },
  { xPct: 0.36, yPct: 0.18 },
  { xPct: 0.36, yPct: 0.34 },
  { xPct: 0.14, yPct: 0.34 },
  { xPct: 0.14, yPct: 0.18 },
];

function savedTextAnnotation(
  id: string,
  value: string,
  options: { kind?: "text" | "callout" | "stamp"; locked?: boolean } = {},
): AnnotationRecord {
  return {
    id,
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: BOX_RING,
      geometry: { type: "centerline", segments: [BOX_RING] },
      color: "#d93829",
      opacity: 1,
      widthPx: 1,
      ...(options.locked ? { locked: true } : {}),
      text: {
        kind: options.kind ?? "text",
        value,
        fontSizePx: 21.333,
      },
    },
    revision: 1,
    updated_at: "2026-12-02T00:00:00.000Z",
  };
}

function savedRectAnnotation(id: string): AnnotationRecord {
  return {
    id,
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: BOX_RING,
      color: "#d93829",
      opacity: 1,
      widthPx: 2,
      shape: { kind: "rect" },
    },
    revision: 1,
    updated_at: "2026-12-02T00:00:00.000Z",
  };
}

function renderLayer(annotations: AnnotationRecord[], activeTool: "select" | "text" | "callout" = "select") {
  return render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <div data-testid="viewer-viewport">
        <div data-page-key="floor-1:0" />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={[
            {
              id: "floor-1",
              name: "Floor 1",
              level_index: 0,
              active_asset_id: null,
              floor_assets: [],
            },
          ]}
          pageCount={{ "floor-1": 1 }}
          activeTool={activeTool}
          annotationsByPage={{ "floor-1:0": annotations }}
        />
      </div>
    </ViewerActiveStateProvider>,
  );
}

/** jsdom draws no canvas, so say that a point in a mark's bounds is on it. */
function stubHitCanvas() {
  vi.stubGlobal("Path2D", class {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    isPointInPath: () => true,
    isPointInStroke: () => true,
    measureText: (words: string) => ({ width: words.length * 8 }),
  } as unknown as CanvasRenderingContext2D);
}

function touchTap(
  target: Element,
  { pointerId = 1, clientX = 220, clientY = 120 }: { pointerId?: number; clientX?: number; clientY?: number } = {},
) {
  fireEvent.pointerDown(target, {
    pointerId,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX,
    clientY,
  });
  fireEvent.pointerUp(target, {
    pointerId,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX,
    clientY,
  });
}

describe("Touch text editing and quick bar Edit text (#575)", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.callback(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-selection-quick-bar")) return 280;
      return 1000;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-selection-quick-bar")) return 44;
      return 500;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.getAttribute("data-testid") === "viewer-viewport") {
        return { left: 0, top: 0, right: 1000, bottom: 500, width: 1000, height: 500, x: 0, y: 0, toJSON: () => ({}) };
      }
      if (this.hasAttribute("data-stroke-selection")) {
        return { left: 140, top: 90, right: 360, bottom: 170, width: 220, height: 80, x: 140, y: 90, toJSON: () => ({}) };
      }
      return { left: 0, top: 0, right: 1000, bottom: 500, width: 1000, height: 500, x: 0, y: 0, toJSON: () => ({}) };
    });
    mutateSavedAnnotationsAction.mockImplementation(
      async (input: { operations: Array<{ annotationId: string; type: string }> }) => ({
        ok: true,
        annotations: input.operations.map((operation) => ({
          id: operation.annotationId,
          revision: 2,
          updatedAt: "2026-12-02T00:00:01.000Z",
        })),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("a style button keeps the box open for typing, and the row works on the box being edited (#711)", async () => {
    stubHitCanvas();
    const styles: Array<{ editing?: boolean } | null> = [];
    const off = addWalkthroughEventListener("walkthrough.stroke.selectionStyle.changed", ({ detail }) => {
      styles.push(detail.selection);
    });
    renderLayer([savedTextAnnotation(TEXT_ID, "Original text")], "text");
    const row = document.createElement("div");
    row.setAttribute("data-testid", "viewer-tool-subrow");
    row.innerHTML = "<button>Bold</button>";
    document.body.append(row);
    const bold = row.querySelector("button")!;
    const press = () => {
      fireEvent.pointerDown(bold);
      fireEvent.blur(document.activeElement!);
      bold.focus();
      fireEvent.click(bold);
    };
    const svg = await waitFor(() => {
      const el = document.querySelector<SVGSVGElement>("svg[data-page-key]") ?? document.querySelector("svg");
      expect(el).not.toBeNull();
      return el!;
    });

    // A saved box.
    touchTap(svg, { pointerId: 6 });
    touchTap(document.querySelector(`[data-stroke-hit-segment="${TEXT_ID}:0"]`)!, { pointerId: 7 });
    const editor = await screen.findByRole("textbox", { name: "Edit text" });
    expect(styles.at(-1)?.editing).toBe(true);
    press();
    await waitFor(() => expect(document.activeElement).toBe(editor));
    fireEvent.pointerDown(svg, { pointerId: 8, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerUp(svg, { pointerId: 8, button: 0, clientX: 800, clientY: 400 });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull());
    expect(styles.at(-1)?.editing).toBeUndefined();

    // A new one.
    fireEvent.pointerDown(svg, { pointerId: 9, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerUp(svg, { pointerId: 9, button: 0, clientX: 800, clientY: 400 });
    const draft = await screen.findByRole("textbox", { name: "Text annotation" });
    fireEvent.change(draft, { target: { value: "Typed" } });
    press();
    await waitFor(() => expect(document.activeElement).toBe(draft));
    expect((draft as HTMLTextAreaElement).value).toBe("Typed");
    row.remove();
    off();
  });

  it("the phone's style sheet keeps the box open, and closing it goes back to typing (#711)", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Original text")], "text");
    const svg = await waitFor(() => {
      const el = document.querySelector<SVGSVGElement>("svg[data-page-key]") ?? document.querySelector("svg");
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.pointerDown(svg, { pointerId: 9, button: 0, clientX: 800, clientY: 400 });
    fireEvent.pointerUp(svg, { pointerId: 9, button: 0, clientX: 800, clientY: 400 });
    const draft = await screen.findByRole("textbox", { name: "Text annotation" });
    fireEvent.change(draft, { target: { value: "Typed" } });
    draft.focus();

    // The sheet opens and takes the focus.
    const sheet = document.createElement("div");
    sheet.setAttribute("data-testid", "tool-settings-sheet");
    sheet.innerHTML = "<button>Bold</button>";
    const dim = document.createElement("div");
    dim.setAttribute("data-testid", "tool-settings-sheet-backdrop");
    document.body.append(dim, sheet);
    const bold = sheet.querySelector("button")!;
    bold.focus();
    fireEvent.pointerDown(bold);
    fireEvent.click(bold);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(document.activeElement).toBe(bold);
    expect(screen.getByRole("textbox", { name: "Text annotation" })).toBe(draft);

    // A tap on the dim shuts it.
    fireEvent.pointerDown(dim);
    fireEvent.click(dim);
    sheet.setAttribute("inert", "");
    await waitFor(() => expect(document.activeElement).toBe(draft));
    expect((draft as HTMLTextAreaElement).value).toBe("Typed");
    sheet.remove();
    dim.remove();
  });

  it("a Text tool tap on a text box picks it and opens no new box, as in Survey (KAL-987)", async () => {
    stubHitCanvas();
    renderLayer([savedTextAnnotation(TEXT_ID, "Original text")], "text");
    const svg = await waitFor(() => {
      const el = document.querySelector<SVGSVGElement>("svg[data-page-key]") ?? document.querySelector("svg");
      expect(el).not.toBeNull();
      return el!;
    });
    touchTap(svg, { pointerId: 7 });
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")?.getAttribute("data-stroke-selection")).toBe(TEXT_ID));
    expect(document.querySelectorAll("textarea")).toHaveLength(0);

    // A quick second tap opens it. (jsdom lays out no letters, so the caret
    // rule falls back to every word picked, as from a menu.)
    touchTap(document.querySelector(`[data-stroke-hit-segment="${TEXT_ID}:0"]`)!, { pointerId: 8 });
    const area = (await screen.findByRole("textbox", { name: "Edit text" })) as HTMLTextAreaElement;
    expect(area.value).toBe("Original text");
    await waitFor(() => expect(document.activeElement).toBe(area));
    expect(area.selectionStart).toBe(0);
    expect(area.selectionEnd).toBe("Original text".length);
  });

  it("a Text tool tap away from every text box still opens a new one", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Original text")], "text");
    const svg = await waitFor(() => {
      const el = document.querySelector<SVGSVGElement>("svg[data-page-key]") ?? document.querySelector("svg");
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.pointerDown(svg, { pointerId: 8, pointerType: "touch", isPrimary: true, button: 0, clientX: 700, clientY: 400 });
    fireEvent.pointerUp(svg, { pointerId: 8, pointerType: "touch", isPrimary: true, button: 0, clientX: 700, clientY: 400 });
    await waitFor(() => expect(document.querySelectorAll("textarea").length).toBe(1));
    expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull();
  });

  it("opens the text editor on a touch double-tap and saves updated words", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Original text")]);

    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });

    // First tap selects only — editor must remain closed.
    touchTap(hitTarget, { pointerId: 1 });
    expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull();
    expect(document.querySelector("[data-stroke-selection]")).not.toBeNull();

    // Quick second touch tap opens the inline text editor.
    touchTap(hitTarget, { pointerId: 2 });
    const editor = await screen.findByRole("textbox", { name: "Edit text" });
    expect((editor as HTMLTextAreaElement).value).toBe("Original text");

    fireEvent.change(editor, { target: { value: "Edited by touch" } });
    fireEvent.blur(editor);

    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const op = mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0];
    expect(op.type).toBe("update");
    expect(op.stroke.text.value).toBe("Edited by touch");
  });

  it("Escape keeps the words typed into a saved box, as Survey", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Original text")]);
    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });
    touchTap(hitTarget, { pointerId: 1 });
    touchTap(hitTarget, { pointerId: 2 });
    const editor = await screen.findByRole("textbox", { name: "Edit text" });
    fireEvent.change(editor, { target: { value: "Changed" } });
    fireEvent.keyDown(editor, { key: "Escape" });

    expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull();
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    expect(mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0].stroke.text.value).toBe("Changed");
  });

  // KAL-1048: voice control and VoiceOver click with no press before it. The
  // box stayed open, and Undo then took it away with the words just typed.
  it("keeps the words when a tool is picked by a click with no press", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Original text")]);
    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });
    touchTap(hitTarget, { pointerId: 1 });
    touchTap(hitTarget, { pointerId: 2 });
    const editor = await screen.findByRole("textbox", { name: "Edit text" });
    fireEvent.change(editor, { target: { value: "Changed" } });
    fireEvent.click(editor, { detail: 0 });
    expect(screen.queryByRole("textbox", { name: "Edit text" })).not.toBeNull();
    fireEvent.click(document.body, { detail: 0 });

    expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull();
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    expect(mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0].stroke.text.value).toBe("Changed");
  });

  it("deletes a text box whose words are all cleared, never bringing the old words back", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Original text")]);
    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });
    touchTap(hitTarget, { pointerId: 1 });
    touchTap(hitTarget, { pointerId: 2 });
    const editor = await screen.findByRole("textbox", { name: "Edit text" });
    fireEvent.change(editor, { target: { value: "   " } });
    fireEvent.blur(editor);

    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const ops = mutateSavedAnnotationsAction.mock.calls[0]![0].operations;
    expect(ops).toHaveLength(1);
    expect(ops[0].type).toBe("delete");
    expect(ops[0].annotationId ?? ops[0].id).toBe(TEXT_ID);
  });

  it("opens the text editor when tap 2 on a compact text box lands on an overlapping edge resize handle", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Compact phone text")]);

    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });

    // Tap 1 selects the box and mounts resize handles.
    touchTap(hitTarget, { pointerId: 1, clientX: 220, clientY: 120 });
    const bottomHandle = await waitFor(() => {
      const el = document.querySelector<HTMLButtonElement>('[data-selection-handle="mb"]');
      expect(el).not.toBeNull();
      return el!;
    });

    // Tap 2 without drag lands on the overlapping 44px touch pad of the edge handle.
    touchTap(bottomHandle, { pointerId: 2, clientX: 220, clientY: 122 });
    const editor = await screen.findByRole("textbox", { name: "Edit text" });
    expect((editor as HTMLTextAreaElement).value).toBe("Compact phone text");
    // Selection resize handles step out of the way while the text editor is open.
    expect(document.querySelector('[data-selection-handle="mb"]')).toBeNull();
  });

  it("opens the words from More, Edit text; the quick bar has no button for it, as in Survey", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Check door frame")]);

    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });

    touchTap(hitTarget, { pointerId: 1 });

    const quickBar = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-selection-quick-bar]");
      expect(el).not.toBeNull();
      return el!;
    });

    expect(within(quickBar).queryByRole("button", { name: "Edit text" })).toBeNull();
    const moreButton = within(quickBar).getByRole("button", { name: "More" });
    fireEvent.click(moreButton);

    const menu = await screen.findByRole("menu", { name: "Annotation" });
    const menuEditItem = within(menu).getByRole("menuitem", { name: "Edit text" });
    fireEvent.click(menuEditItem);

    const editorFromMenu = await screen.findByRole("textbox", { name: "Edit text" });
    expect((editorFromMenu as HTMLTextAreaElement).value).toBe("Check door frame");
  });

  it("does not open text edit on a touch drag or for locked text or shapes, and opens it for a stamp", async () => {
    renderLayer([
      savedTextAnnotation(TEXT_ID, "Movable text"),
      savedTextAnnotation(LOCKED_TEXT_ID, "Locked text", { locked: true }),
      savedTextAnnotation(STAMP_ID, "APPROVED", { kind: "stamp" }),
      savedRectAnnotation(RECT_ID),
    ]);

    const textHit = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });

    // Touch tap followed by a drag (> 10px movement) must move instead of opening text edit.
    touchTap(textHit, { pointerId: 1, clientX: 220, clientY: 120 });
    fireEvent.pointerDown(textHit, {
      pointerId: 2,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      clientX: 220,
      clientY: 120,
    });
    fireEvent.pointerMove(textHit, {
      pointerId: 2,
      pointerType: "touch",
      isPrimary: true,
      clientX: 260,
      clientY: 120,
    });
    fireEvent.pointerUp(textHit, {
      pointerId: 2,
      pointerType: "touch",
      isPrimary: true,
      clientX: 260,
      clientY: 120,
    });
    expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull();

    // Locked text: touch double-tap does not open editor and quick bar has no Edit text.
    const lockedHit = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${LOCKED_TEXT_ID}:0"]`)!;
    touchTap(lockedHit, { pointerId: 3 });
    touchTap(lockedHit, { pointerId: 4 });
    expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull();
    const lockedQuickBar = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-selection-quick-bar]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(within(lockedQuickBar).queryByRole("button", { name: "Edit text" })).toBeNull();

    // Stamp: its words can be changed, as Survey's.
    const stampHit = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${STAMP_ID}:0"]`)!;
    touchTap(stampHit, { pointerId: 5 });
    touchTap(stampHit, { pointerId: 6 });
    const stampEditor = await screen.findByRole("textbox", { name: "Edit text" });
    expect((stampEditor as HTMLTextAreaElement).value).toBe("APPROVED");
    fireEvent.keyDown(stampEditor, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull());

    // Shape: quick bar has no Edit text.
    const rectHit = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${RECT_ID}:0"]`)!;
    touchTap(rectHit, { pointerId: 7 });
    const rectQuickBar = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-selection-quick-bar]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(within(rectQuickBar).queryByRole("button", { name: "Edit text" })).toBeNull();
  });

  it("keeps mouse double-click editing and touch delete working", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Keep working")]);

    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });

    // Mouse double-click still opens the editor.
    fireEvent.doubleClick(hitTarget);
    const editor = await screen.findByRole("textbox", { name: "Edit text" });
    expect((editor as HTMLTextAreaElement).value).toBe("Keep working");
    fireEvent.keyDown(editor, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull());

    // Single touch tap selects and Delete removes the saved text markup.
    const hitAfterEscape = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`)!;
    touchTap(hitAfterEscape, { pointerId: 10 });
    const quickBar = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-selection-quick-bar]");
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.click(within(quickBar).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    expect(mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0].type).toBe("delete");
  });

  it("commits and closes the text editor on a blank-plan touch tap or mouse click even when blur is suppressed", async () => {
    renderLayer([savedTextAnnotation(TEXT_ID, "Before blank tap")]);

    const hitTarget = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });
    const blankPlan = document.querySelector<HTMLElement>('[data-page-key="floor-1:0"]')!;

    // 1. Open with a double tap, change words, then touch-tap blank plan space (no blur event).
    touchTap(hitTarget, { pointerId: 19 });
    touchTap(hitTarget, { pointerId: 20 });

    const touchEditor = await screen.findByRole("textbox", { name: "Edit text" });
    fireEvent.change(touchEditor, { target: { value: "Saved by blank touch tap" } });

    // Tapping inside the textarea must keep the editor open.
    fireEvent.pointerDown(touchEditor, { pointerId: 21, pointerType: "touch", button: 0 });
    expect(screen.queryByRole("textbox", { name: "Edit text" })).not.toBeNull();

    // Tapping blank plan space commits and closes even when touch navigation prevents blur.
    fireEvent.pointerDown(blankPlan, { pointerId: 22, pointerType: "touch", button: 0 });
    fireEvent.pointerUp(blankPlan, { pointerId: 22, pointerType: "touch", button: 0 });

    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull());
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    expect(mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0].stroke.text.value).toBe(
      "Saved by blank touch tap",
    );

    // 2. Open via mouse double-click, change words, then mouse-click blank plan space (and verify no double-commit if blur also fires).
    mutateSavedAnnotationsAction.mockClear();
    const hitAfterTouch = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(`[data-stroke-hit-segment="${TEXT_ID}:0"]`);
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.doubleClick(hitAfterTouch);
    const mouseEditor = await screen.findByRole("textbox", { name: "Edit text" });
    fireEvent.change(mouseEditor, { target: { value: "Saved by blank mouse click" } });

    fireEvent.pointerDown(blankPlan, { pointerId: 23, pointerType: "mouse", button: 0 });
    fireEvent.blur(mouseEditor);
    fireEvent.pointerUp(blankPlan, { pointerId: 23, pointerType: "mouse", button: 0 });

    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Edit text" })).toBeNull());
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    expect(mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0].stroke.text.value).toBe(
      "Saved by blank mouse click",
    );
  });
});
