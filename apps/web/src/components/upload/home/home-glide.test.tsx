// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion, type FakeAnimation } from "@/test/fake-animations";
import { MOTION_MS } from "@/lib/motion";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";

// A tiny layout engine for jsdom: notices stack 40px apart under the 100px
// header, the list card sits under them, and its rows are 50px apart.
const realRect = Element.prototype.getBoundingClientRect;
function fakeRect(this: Element): DOMRect {
  const doc = this.ownerDocument;
  const notices = Array.from(doc.querySelectorAll("main > [data-home-notice]:not([data-exit-ghost])"));
  // On a phone the bulk actions wrap the header onto a second 30px row.
  const header = doc.querySelector('[data-testid="delete-selected-button"]') ? 130 : 100;
  const sectionTop = header + notices.length * 40;
  let top = 0;
  let height = 20;
  const el = this as HTMLElement;
  if (el.dataset?.homeNotice !== undefined && !el.hasAttribute("data-exit-ghost")) {
    top = header + notices.indexOf(el) * 40;
    height = 36;
  } else if (el.dataset?.testid === "dropzone") {
    top = sectionTop;
    height = 400;
  } else if (el.dataset?.homeCard !== undefined) {
    const cards = Array.from(doc.querySelectorAll("[data-home-card]"));
    top = sectionTop + 40 + cards.indexOf(el) * 50;
    height = 48;
  }
  return { left: 0, top, width: 600, height, right: 600, bottom: top + height, x: 0, y: top, toJSON() {} } as DOMRect;
}

function walkthrough(id: string, name: string): Walkthrough {
  return {
    id,
    name,
    address: "",
    status: "field-ready",
    updated_at: "2026-05-29T12:00:00Z",
    stats: { floors: 1, nodes: 0, notes: 0, photos: 0, audioMs: 0, fileFormat: "pdf" },
  };
}

const A = walkthrough("a", "Alpha");
const B = walkthrough("b", "Bravo");
const C = walkthrough("c", "Charlie");

function props(overrides: Partial<ComponentProps<typeof HomeIndex>> = {}): ComponentProps<typeof HomeIndex> {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-05-29T12:00:00Z"),
    walkthroughs: [A, B, C],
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

const card = (id: string) => document.querySelector<HTMLElement>(`[data-home-card="${id}"]`)!;
const translateOf = (anim: FakeAnimation) => anim.keyframes[0]?.translate;

let fake: ReturnType<typeof installFakeAnimations>;

beforeEach(() => {
  setReducedMotion(false);
  vi.useFakeTimers();
  Element.prototype.getBoundingClientRect = fakeRect;
  fake = installFakeAnimations();
});

afterEach(() => {
  cleanup();
  fake.restore();
  Element.prototype.getBoundingClientRect = realRect;
  vi.useRealTimers();
});

describe("Home's list glides instead of jumping (KAL-865)", () => {
  it("slides the walkthroughs that stay up into a removed one's place, on the collapse time", () => {
    const view = render(<HomeIndex {...props()} />);
    view.rerender(<HomeIndex {...props({ walkthroughs: [B, C] })} />);
    const [glideB] = fake.on(card("b"));
    expect(translateOf(glideB)).toBe("0px 50px");
    expect(glideB.options.duration).toBe(MOTION_MS.collapse);
    expect(translateOf(fake.on(card("c"))[0])).toBe("0px 50px");
  });

  it("fades in a walkthrough that arrives, without moving the ones above it", () => {
    const view = render(<HomeIndex {...props({ walkthroughs: [A, B] })} />);
    view.rerender(<HomeIndex {...props({ walkthroughs: [A, B, C] })} />);
    expect(fake.on(card("a"))).toHaveLength(0);
    expect(fake.on(card("c"))[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  });

  it("a notice fades in and the list card glides down from where it was; its rows ride along", () => {
    const view = render(<HomeIndex {...props()} />);
    view.rerender(<HomeIndex {...props({ deleteError: "Offline" })} />);
    const notice = document.querySelector<HTMLElement>('[data-home-notice="delete-error"]')!;
    expect(fake.on(notice)[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(translateOf(fake.on(screen.getByTestId("dropzone"))[0])).toBe("0px -40px");
    expect(fake.on(card("a"))).toHaveLength(0);
  });

  it("a notice that goes stays drawn, lifeless, while it fades, and the card rises into its place", () => {
    const view = render(<HomeIndex {...props({ deleteError: "Offline" })} />);
    view.rerender(<HomeIndex {...props({ deleteError: null })} />);
    expect(screen.queryByRole("alert")).toBeNull();
    const ghost = document.querySelector<HTMLElement>("main > [data-exit-ghost]")!;
    expect(ghost).not.toBeNull();
    expect(ghost.getAttribute("aria-hidden")).toBe("true");
    expect(ghost.textContent).toContain("Couldn");
    expect(ghost.style.position).toBe("absolute");
    expect(translateOf(fake.on(screen.getByTestId("dropzone"))[0])).toBe("0px 40px");
    fake.on(ghost)[0].finish();
    expect(ghost.isConnected).toBe(false);
  });

  it("the bulk actions wrapping the phone header slide the list down instead of shoving it", () => {
    const view = render(<HomeIndex {...props({ selectMode: false })} />);
    view.rerender(<HomeIndex {...props({ selectMode: true })} />);
    expect(translateOf(fake.on(screen.getByTestId("dropzone"))[0])).toBe("0px -30px");
    view.rerender(<HomeIndex {...props({ selectMode: false })} />);
    expect(translateOf(fake.on(screen.getByTestId("dropzone")).at(-1)!)).toBe("0px 30px");
  });

  it("a switch to Tiles fades the new results in instead of sliding every card", () => {
    render(<HomeIndex {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "List view" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Tiles" }));
    const results = card("a").closest(".overflow-y-auto") as HTMLElement;
    expect(fake.on(results)[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fake.on(card("a"))).toHaveLength(0);
  });

  it("changes at once under Reduce motion", () => {
    setReducedMotion(true);
    const view = render(<HomeIndex {...props({ deleteError: "Offline" })} />);
    view.rerender(<HomeIndex {...props({ walkthroughs: [B, C] })} />);
    expect(fake.calls).toHaveLength(0);
    expect(document.querySelector("[data-exit-ghost]")).toBeNull();
  });
});
