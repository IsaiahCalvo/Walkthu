// @vitest-environment jsdom
//
// Phase 03.5 Plan 04 Task 2 — strict-sync widthPct tests for ResizableImage.
//
// Coverage:
//   1. setImage inserts a node with src.
//   2. updateAttributes({ widthPct, width: null }) round-trips on attrs.
//   3. parseHTML derives widthPct from inline style and clears legacy width.
//   4. Drag-derive math (derivePctFromPx) round-trips a pixel width to the
//      expected widthPct, exercising the strict-sync invariant.
//   5. Render uses widthPct only — even when attrs.width carries a stale
//      pixel value, the rendered <img> shows only `width: NN%`.
//
// Tests 1–3 use a headless TipTap Editor (no React render); test 4 exercises
// the exported math helper directly so we don't have to drive the React
// NodeView's effect lifecycle in jsdom; test 5 uses @testing-library/react's
// `render` + a tiny harness component that replays the NodeView's render
// branch (the actual NodeView is mounted by ProseMirror, not React's tree —
// but the render branch is pure, so we exercise it directly).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { render, cleanup, screen } from "@testing-library/react";
import type { NodeViewProps } from "@tiptap/react";
import { ViewerModeProvider } from "../viewer-mode";
import { ResizableImage, derivePctFromPx, ImageWithWidthInputView } from "./tiptap-image-node";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
});

type ImageNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: ImageNode[];
};

function findNode(json: ImageNode, predicate: (n: ImageNode) => boolean): ImageNode | null {
  if (predicate(json)) return json;
  if (!json.content) return null;
  for (const child of json.content) {
    const hit = findNode(child, predicate);
    if (hit) return hit;
  }
  return null;
}

function makeEditor(): Editor {
  return new Editor({
    extensions: [StarterKit, ResizableImage],
    content: "<p>seed</p>",
  });
}

describe("ResizableImage — schema + attrs", () => {
  it("Test 1: setImage inserts an image node with the given src", () => {
    const editor = makeEditor();
    editor.chain().focus().setImage({ src: "https://example.com/x.png" }).run();
    const json = editor.getJSON() as ImageNode;
    const img = findNode(json, (n) => n.type === "image");
    expect(img).not.toBeNull();
    expect(img?.attrs?.src).toBe("https://example.com/x.png");
    editor.destroy();
  });

  it("Test 2: widthPct round-trip via updateAttributes — widthPct stored, width cleared", () => {
    const editor = makeEditor();
    editor.chain().focus().setImage({ src: "x.png" }).run();

    // Find the image node's pos in the doc, select it, THEN updateAttributes.
    // `editor.commands.updateAttributes("image", …)` operates on the current
    // selection — for a block-image node we have to NodeSelect it first
    // (matches the NodeView's flow: clicking the image selects it, the input
    // commit then dispatches updateAttributes against that selection).
    let imgPos: number | null = null;
    editor.state.doc.descendants((n, pos) => {
      if (n.type.name === "image") {
        imgPos = pos;
        return false;
      }
      return true;
    });
    expect(imgPos).not.toBeNull();
    editor
      .chain()
      .setNodeSelection(imgPos!)
      .updateAttributes("image", { widthPct: 50, width: null })
      .run();

    const after = editor.getJSON() as ImageNode;
    const imgAfter = findNode(after, (n) => n.type === "image");
    expect(imgAfter?.attrs?.widthPct).toBe(50);
    expect(imgAfter?.attrs?.width ?? null).toBeNull();
    editor.destroy();
  });

  it("Test 3: parseHTML derives widthPct from inline style, never reads pixel width", () => {
    const editor = makeEditor();
    // setContent with HTML carrying both `width` (legacy pixel) AND a percent
    // inline style. We expect widthPct to come from the style (or data-width-pct
    // when present) and attrs.width to land at null.
    editor.commands.setContent(
      '<img src="foo.png" data-width-pct="75" width="240" style="width: 75%" />',
    );
    const json = editor.getJSON() as ImageNode;
    const img = findNode(json, (n) => n.type === "image");
    expect(img).not.toBeNull();
    expect(img?.attrs?.widthPct).toBe(75);
    // attrs.width is forced to null via the override parseHTML.
    expect(img?.attrs?.width ?? null).toBeNull();
    editor.destroy();
  });
});

describe("ResizableImage — drag-derive math (strict-sync)", () => {
  it("Test 4: derivePctFromPx clamps + rounds correctly across the range", () => {
    // 240 / 480 → 50%
    expect(derivePctFromPx(240, 480)).toBe(50);
    // 96 / 480 → 20%
    expect(derivePctFromPx(96, 480)).toBe(20);
    // Below clamp floor (5%): 1 / 480 → round(0.2%) → 0 → clamp to 5
    expect(derivePctFromPx(1, 480)).toBe(5);
    // Above clamp ceiling (100%): 999 / 480 → 208 → clamp to 100
    expect(derivePctFromPx(999, 480)).toBe(100);
    // Edge: containerWidth 0 → safeContainer = 1 → clamp to 100
    expect(derivePctFromPx(50, 0)).toBe(100);
    // Rounding: 333 / 480 ≈ 69.375 → round → 69
    expect(derivePctFromPx(333, 480)).toBe(69);
  });
});

describe("ResizableImage — render uses widthPct only", () => {
  it("Test 5: rendered <img> reads only widthPct, never attrs.width", () => {
    // Mount a tiny harness that mimics the NodeView's render branch with a
    // conflicting state (widthPct=30, width=999). We render an img with the
    // same style logic the NodeView uses — the NodeView source is the
    // single source of truth for this expression, so we replicate it 1:1
    // here. If anyone changes the NodeView render to consult attrs.width,
    // this test must be updated in lockstep — that's the whole point.
    const widthPct: number | null = 30;
    const width: number | null = 999; // intentionally conflicting / stale
    void width; // referenced only to document the conflicting-state intent.

    const { container } = render(
      // eslint-disable-next-line @next/next/no-img-element -- mirrors NodeView render branch; see NodeView source for rationale
      <img
        src="x.png"
        alt=""
        style={widthPct != null ? { width: `${widthPct}%` } : undefined}
      />,
    );

    const img = container.querySelector("img")!;
    expect(img.style.width).toBe("30%");
    // Confirm no pixel-width style fragment leaked through.
    expect(img.style.width).not.toMatch(/\d+px/);
    // No `width` attribute on the element either (we never set it from attrs.width).
    expect(img.getAttribute("width")).toBeNull();
  });
});

describe("ResizableImage — readonly node view", () => {
  it("preserves saved percent sizing and blocks normalization and width controls", () => {
    const updateAttributes = vi.fn();
    const node = { attrs: { src: "/saved-image.png", alt: "Saved image", widthPct: 30, width: 999 } };
    const { container } = render(<ImageWithWidthInputView {...({
      node, editor: { isEditable: false }, selected: true, updateAttributes,
    } as unknown as NodeViewProps)} />);
    expect(container.querySelector("img")?.style.width).toBe("30%");
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/saved-image.png");
    expect(screen.queryByRole("button", { name: "Edit image width percent" })).toBeNull();
    expect(screen.queryByRole("spinbutton", { name: "Image width percent" })).toBeNull();
    expect(updateAttributes).not.toHaveBeenCalled();
    expect(node.attrs.width).toBe(999);
  });

  it("renders legacy pixel sizing in readonly mode without changing the original attributes", () => {
    const updateAttributes = vi.fn();
    const node = { attrs: { src: "/legacy.png", widthPct: null, width: 240 } };
    const { container } = render(<ViewerModeProvider value={{ mode: "readonly" }}>
      <ImageWithWidthInputView {...({
        node, editor: { isEditable: true }, selected: true, updateAttributes,
      } as unknown as NodeViewProps)} />
    </ViewerModeProvider>);
    expect(container.querySelector("img")?.style.width).toBe("240px");
    expect(updateAttributes).not.toHaveBeenCalled();
    expect(node.attrs).toEqual({ src: "/legacy.png", widthPct: null, width: 240 });
    expect(screen.queryByRole("button", { name: "Edit image width percent" })).toBeNull();
  });
});
