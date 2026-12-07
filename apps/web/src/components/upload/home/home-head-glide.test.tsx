// @vitest-environment jsdom
// Tester on PR 902: Select mode swapped Share / Delete / Cancel in at once and
// the search field jumped ~128px at 1280. The page head's controls now glide
// to their new places, and a button that comes fades in.
import type { ComponentProps } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { MOTION_MS } from "@/lib/motion";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";

// The head lays out right to left: with Share and Delete in, the search
// field and Select sit 128px further left.
const realRect = Element.prototype.getBoundingClientRect;
function fakeRect(this: Element): DOMRect {
  const doc = this.ownerDocument;
  const bulk = doc.querySelector('[data-testid="delete-selected-button"]') ? 128 : 0;
  const el = this as HTMLElement;
  const at: Record<string, number> = { search: 700, select: 950, onedrive: 1010, upload: 1080, share: 830, delete: 890 };
  const key = el.dataset?.homeControl;
  let left = 0;
  if (key !== undefined) left = key === "upload" ? at.upload : at[key] - (key === "share" || key === "delete" ? 0 : bulk);
  return { left, top: 16, width: 60, height: 28, right: left + 60, bottom: 44, x: left, y: 16, toJSON() {} } as DOMRect;
}

function walkthrough(id: string): Walkthrough {
  return {
    id,
    name: id,
    address: "",
    status: "field-ready",
    updated_at: "2026-05-29T12:00:00Z",
    stats: { floors: 1, nodes: 0, notes: 0, photos: 0, audioMs: 0, fileFormat: "pdf" },
  };
}

function props(overrides: Partial<ComponentProps<typeof HomeIndex>> = {}): ComponentProps<typeof HomeIndex> {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-05-29T12:00:00Z"),
    walkthroughs: [walkthrough("a"), walkthrough("b")],
    templates: [],
    selectMode: true,
    selectedIds: new Set<string>(),
    deleteError: null,
    onToggleSelect: vi.fn(),
    onOpenWalkthrough: vi.fn(),
    onEnterSelectMode: vi.fn(),
    onExitSelectMode: vi.fn(),
    onDeleteSelected: vi.fn(),
    onShareSelected: vi.fn(),
    hasMoreWalkthroughs: false,
    isLoadingMoreWalkthroughs: false,
    loadMoreWalkthroughsError: null,
    onLoadMoreWalkthroughs: vi.fn(),
    onJumpToTemplates: vi.fn(),
    onUpload: vi.fn(),
    uploadDisabled: false,
    uploadError: null,
    onRetryUpload: vi.fn(),
    ...overrides,
  };
}

const control = (key: string) => document.querySelector<HTMLElement>(`[data-home-control="${key}"]`)!;
let fake: ReturnType<typeof installFakeAnimations>;

beforeEach(() => {
  setReducedMotion(false);
  Element.prototype.getBoundingClientRect = fakeRect;
  fake = installFakeAnimations();
});

afterEach(() => {
  cleanup();
  fake.restore();
  Element.prototype.getBoundingClientRect = realRect;
});

describe("Home's page head glides when Select mode swaps its buttons", () => {
  it("slides the search field and Select left, and fades Share and Delete in", () => {
    const view = render(<HomeIndex {...props()} />);
    view.rerender(<HomeIndex {...props({ selectedIds: new Set(["a"]) })} />);
    const [search] = fake.on(control("search"));
    expect(search.keyframes[0]?.translate).toBe("128px 0px");
    expect(search.options.duration).toBe(MOTION_MS.collapse);
    expect(fake.on(control("select"))[0].keyframes[0]?.translate).toBe("128px 0px");
    expect(fake.on(control("share"))[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fake.on(control("delete"))[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fake.on(control("upload"))).toHaveLength(0);
  });

  it("slides them back when the selection clears", () => {
    const view = render(<HomeIndex {...props({ selectedIds: new Set(["a"]) })} />);
    view.rerender(<HomeIndex {...props()} />);
    expect(fake.on(control("search"))[0].keyframes[0]?.translate).toBe("-128px 0px");
    expect(screen.queryByTestId("delete-selected-button")).toBeNull();
  });

  it("moves at once under Reduce motion", () => {
    setReducedMotion(true);
    const view = render(<HomeIndex {...props()} />);
    view.rerender(<HomeIndex {...props({ selectedIds: new Set(["a"]) })} />);
    expect(fake.calls).toHaveLength(0);
  });
});

describe("motion stays on the suite table", () => {
  const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");

  it("a surface swap stops the root group's own 250ms move", () => {
    expect(css).toMatch(/html\[data-surface-swap\]::view-transition-group\(root\) \{\s*animation: none;\s*\}/);
  });

  it("a Tailwind transition with no duration takes the state time and ease, so Reduce motion stops it", () => {
    expect(css).toMatch(/--default-transition-duration: var\(--motion-state\);/);
    expect(css).toMatch(/--default-transition-timing-function: var\(--ease-state\);/);
  });
});
