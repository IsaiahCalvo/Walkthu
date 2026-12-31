// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaRecord } from "@/lib/walkthroughs";
import { DIALOG_NATIVE, DIALOG_TITLE } from "../../dialog-look";
import { MediaLightbox } from "./media-lightbox";
import {
  LIGHTBOX_DIALOG_CLASS,
  LIGHTBOX_NEXT_CLASS,
  LIGHTBOX_PREV_CLASS,
  LIGHTBOX_STAGE_CLASS,
  LIGHTBOX_TITLE_CLASS,
} from "./media-lightbox-styles";

function photo(id: string): MediaRecord {
  return { id, kind: "photo", node_id: "n1", captured_at_ms: 0, storage_path: `${id}.jpg`, signedUrl: `https://example.test/${id}.jpg` };
}
const ITEMS = [photo("a"), photo("b"), photo("c")];

beforeEach(() => {
  vi.useFakeTimers();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Walkthru's photo viewer wears Survey's look (KAL-925)", () => {
  it("is the shared dialog card on the scrim, with no one-off black or white", () => {
    expect(LIGHTBOX_DIALOG_CLASS).toContain(DIALOG_NATIVE);
    expect(LIGHTBOX_TITLE_CLASS).toContain(DIALOG_TITLE);
    expect(LIGHTBOX_STAGE_CLASS).toContain("bg-[var(--bg-canvas-deep)]");
    expect(LIGHTBOX_STAGE_CLASS).toContain("rounded-[8px]");
    for (const cls of [LIGHTBOX_DIALOG_CLASS, LIGHTBOX_STAGE_CLASS, LIGHTBOX_PREV_CLASS, LIGHTBOX_NEXT_CLASS]) {
      expect(cls).not.toMatch(/bg-black|bg-white|bg-neutral|text-white|#[0-9a-f]{3,8}/i);
    }
  });

  it("gives prev and next Survey's 24px icon button, 44px to a finger, that never changes size", () => {
    for (const cls of [LIGHTBOX_PREV_CLASS, LIGHTBOX_NEXT_CLASS]) {
      expect(cls).toContain("h-6 w-6");
      expect(cls).toContain("pointer-coarse:h-11 pointer-coarse:w-11");
      expect(cls).toContain("bg-[var(--paper)]");
      expect(cls).toContain("hover:[&>svg]:scale-[1.12]");
      expect(cls).toContain("active:[&>svg]:scale-[0.88]");
      // Only colour and the glyph's transform move: no size or place change.
      expect(cls).not.toMatch(/hover:(w|h|p|m|top|left|right)-/);
      // The keyboard ring is the shared grey one, never a coral one.
      expect(cls).not.toContain("accent");
    }
  });

  it("asks for a photo that did not come again: Try again, the connection back, and the next opening", () => {
    const box = (open: boolean) => <MediaLightbox open={open} items={ITEMS} initialIndex={0} onClose={vi.fn()} />;
    const { rerender } = render(box(true));
    const image = () => screen.getByTestId("lightbox-image");
    const fail = () => {
      const lost = image();
      fireEvent.error(lost);
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t open this photo. Try again.");
      return lost;
    };
    const asked = (lost: HTMLElement) => {
      expect(screen.queryByRole("alert")).toBeNull();
      expect(image()).not.toBe(lost);
      expect(image()).toBeVisible();
    };

    let lost = fail();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    asked(lost);
    lost = fail();
    act(() => void window.dispatchEvent(new Event("online")));
    asked(lost);
    lost = fail();
    rerender(box(false));
    rerender(box(true));
    asked(lost);
  });

  it("titles the card with the counter and the shared close", () => {
    render(<MediaLightbox open items={ITEMS} initialIndex={1} onClose={vi.fn()} />);
    expect(screen.getByTestId("lightbox-counter")).toHaveTextContent("Photo 2 of 3");
    expect(screen.getByRole("button", { name: "Close media viewer" })).toHaveAttribute("data-plain-states");
    const prev = screen.getByRole("button", { name: "Previous item" });
    const svg = prev.querySelector("svg")!;
    expect(svg.getAttribute("width")).toBe("16");
  });

  it("hides the arrow at either end, as Survey does, and the arrow keys flip", () => {
    render(<MediaLightbox open items={ITEMS} initialIndex={0} onClose={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Previous item" })).toBeNull();
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(screen.getByTestId("lightbox-counter")).toHaveTextContent("Photo 3 of 3");
    expect(screen.queryByRole("button", { name: "Next item" })).toBeNull();
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(screen.getByTestId("lightbox-counter")).toHaveTextContent("Photo 2 of 3");
  });

  it("keeps focus in the card when the arrow in use goes away", () => {
    render(<MediaLightbox open items={ITEMS} initialIndex={1} onClose={vi.fn()} />);
    const next = screen.getByRole("button", { name: "Next item" });
    next.focus();
    fireEvent.click(next);
    expect(screen.getByRole("button", { name: "Previous item" })).toHaveFocus();
  });

  it("closes on Escape and fades out on the dialog exit time", () => {
    const onClose = vi.fn();
    const { rerender } = render(<MediaLightbox open items={ITEMS} initialIndex={2} onClose={onClose} />);
    const dialog = screen.getByTestId("media-lightbox") as HTMLDialogElement;
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();

    rerender(<MediaLightbox open={false} items={ITEMS} initialIndex={0} onClose={onClose} />);
    expect(dialog.hasAttribute("data-leaving")).toBe(true);
    // The picture it fades out on is the one that was showing.
    expect(screen.getByTestId("lightbox-counter")).toHaveTextContent("Photo 3 of 3");
    // A second Escape during the fade is the viewer's, not the Node card's.
    const again = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.body.dispatchEvent(again);
    expect(again.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(dialog.open).toBe(false);
  });

  it("opens again at the item that was clicked", () => {
    const { rerender } = render(<MediaLightbox open items={ITEMS} initialIndex={0} onClose={vi.fn()} />);
    rerender(<MediaLightbox open={false} items={ITEMS} initialIndex={0} onClose={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender(<MediaLightbox open items={ITEMS} initialIndex={2} onClose={vi.fn()} />);
    expect(screen.getByTestId("lightbox-counter")).toHaveTextContent("Photo 3 of 3");
  });

  it("goes to the next photo on a sideways swipe, not on an up and down one", () => {
    render(<MediaLightbox open items={ITEMS} initialIndex={0} onClose={vi.fn()} />);
    const stage = screen.getByTestId("lightbox-stage");
    const swipe = (dx: number, dy: number) => {
      fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 200 }] });
      fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 200 + dx, clientY: 200 + dy }] });
    };
    swipe(-90, 10);
    expect(screen.getByTestId("lightbox-counter")).toHaveTextContent("Photo 2 of 3");
    swipe(-60, 200);
    expect(screen.getByTestId("lightbox-counter")).toHaveTextContent("Photo 2 of 3");
    swipe(90, 0);
    swipe(90, 0);
    expect(screen.getByTestId("lightbox-counter")).toHaveTextContent("Photo 1 of 3");
  });
});
