// @vitest-environment jsdom
// Tester on PR 910: leaving Select mode, Share and Delete vanished at once
// while the buttons that came faded in. A button that goes now stays drawn
// where it was and fades out on the menu exit time.
import type { ComponentProps } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { EASE_IN, MOTION_MS } from "@/lib/motion";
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
    selectMode: false,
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

describe("Home's page head fades out the buttons that go", () => {
  it("keeps the Select-mode actions drawn where they were while they fade out", () => {
    const view = render(<HomeIndex {...props({ selectMode: true })} />);
    view.rerender(<HomeIndex {...props()} />);
    const ghosts = Array.from(document.querySelectorAll<HTMLElement>("[data-exit-ghost]"));
    expect(ghosts.map((ghost) => ghost.dataset.homeControl).sort()).toEqual(["all", "copy", "delete", "download", "duplicate", "labels", "move", "share"]);
    for (const ghost of ghosts) {
      const [fade] = fake.on(ghost);
      expect(fade.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
      expect(fade.options.duration).toBe(MOTION_MS.menuExit);
      expect(fade.options.easing).toBe(EASE_IN);
      expect(ghost.getAttribute("aria-hidden")).toBe("true");
      expect(ghost.hasAttribute("inert")).toBe(true);
      expect(ghost.style.position).toBe("absolute");
    }
    expect(control("search").getAttribute("data-exit-ghost")).toBeNull();
    expect(fake.on(control("search"))[0].keyframes[0]?.translate).toBe("-128px 0px");
    expect(screen.queryByTestId("share-selected-button")).toBeNull();
    expect(screen.queryByTestId("delete-selected-button")).toBeNull();
  });

  it("drops the ghosts when the fade ends", () => {
    const view = render(<HomeIndex {...props({ selectMode: true })} />);
    view.rerender(<HomeIndex {...props()} />);
    for (const ghost of document.querySelectorAll<HTMLElement>("[data-exit-ghost]")) fake.on(ghost)[0].finish();
    expect(document.querySelectorAll("[data-exit-ghost]")).toHaveLength(0);
  });

  it("a ghost is never taken for a control on the next change", () => {
    const view = render(<HomeIndex {...props({ selectMode: true })} />);
    view.rerender(<HomeIndex {...props()} />);
    view.rerender(<HomeIndex {...props({ selectMode: true })} />);
    expect(fake.on(control("share"))[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(document.querySelectorAll('[data-home-control="share"]:not([data-exit-ghost])')).toHaveLength(1);
  });

  it("goes at once under Reduce motion", () => {
    setReducedMotion(true);
    const view = render(<HomeIndex {...props({ selectMode: true })} />);
    view.rerender(<HomeIndex {...props()} />);
    expect(document.querySelectorAll("[data-exit-ghost]")).toHaveLength(0);
    expect(fake.calls).toHaveLength(0);
  });
});
