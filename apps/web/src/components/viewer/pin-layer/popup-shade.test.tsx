// @vitest-environment jsdom

// PR 960 (tester): on a grow the card's moving sides start at the pill's old
// bounds, so the card's own clip cut its shadow into a hard band the width of
// the pill. While it glides the card draws no shadow and only its body is
// clipped; the shadow is the card's own box-shadow on a lifeless shell under
// it whose box glides from the old bounds to the new ones, corners included.
// At the end the shell is the card, so nothing is handed off.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { MOTION_MS } from "@/lib/motion";
import { scaleBoxShadow, usePopupGlide } from "./use-popup-glide";

let drawn = { top: 300 };

function Card({ stage, root }: { stage: string; root: HTMLElement }) {
  const setRef = usePopupGlide(stage, 1, root);
  return (
    <div
      ref={(node) => {
        setRef(node);
        if (node) {
          node.getBoundingClientRect = () => {
            const height = node.querySelector("section") ? 200 : 40;
            return { left: 100, top: drawn.top, width: 220, height, right: 320, bottom: drawn.top + height } as DOMRect;
          };
        }
      }}
      style={{ position: "absolute", left: 100, top: 300, boxShadow: "0 18px 48px rgba(0, 0, 0, 0.45)" }}
      data-testid="pin-popup"
      data-pin-id="n1"
    >
      <header>Tag</header>
      {stage === "full" ? <section>Notes</section> : null}
    </div>
  );
}

let fake: ReturnType<typeof installFakeAnimations>;
let root: HTMLElement;

beforeEach(() => {
  setReducedMotion(false);
  vi.useFakeTimers();
  fake = installFakeAnimations();
  root = document.createElement("div");
  root.setAttribute("data-popup-portal", "");
  document.body.appendChild(root);
  drawn = { top: 300 };
});

afterEach(() => {
  cleanup();
  fake.restore();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("the Node card's shadow follows its grow (PR 960)", () => {
  it("scales the card's box-shadow to the screen and leaves colours alone", () => {
    expect(scaleBoxShadow("rgba(0, 0, 0, 0.45) 0px 18px 48px 0px")).toBe("rgba(0, 0, 0, 0.45) 0px 18px 48px 0px");
    expect(scaleBoxShadow("rgba(0, 0, 0, 0.45) 0px 18px 48px 0px", 0.5)).toBe("rgba(0, 0, 0, 0.45) 0px 9px 24px 0px");
    expect(scaleBoxShadow("none")).toBeNull();
    expect(scaleBoxShadow("")).toBeNull();
  });

  it("draws the card's shadow on a shell that glides from the old bounds to the card, then hands nothing off", async () => {
    const view = render(<Card stage="compact-mid" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.rerender(<Card stage="full" root={root} />);

    const shell = root.querySelector<HTMLElement>("[data-popup-shell]")!;
    expect(shell).not.toBeNull();
    expect(shell.childElementCount).toBe(0);
    expect(shell.style.boxShadow).toBe("0 18px 48px rgba(0, 0, 0, 0.45)");
    expect(shell.style.pointerEvents).toBe("none");
    expect(shell.getAttribute("aria-hidden")).toBe("true");
    expect(shell.style.zIndex).toBe("10");
    // The card draws no shadow meanwhile, and none is animated.
    expect(card.style.boxShadow).toBe("none");
    expect(fake.on(card).filter((anim) => anim.keyframes.some((frame) => "boxShadow" in frame))).toHaveLength(0);

    const reveal = fake.on(card).find((anim) => anim.id === "popup-reveal")!;
    // Only the body is clipped: the still sides sit on the card's edge so its round corners show.
    // The pin keeps the clip on the main thread, in step with the shell.
    expect(reveal.keyframes).toEqual([
      { clipPath: "inset(0px 0px 160px 0px round 8px)", "--popup-glide-pin": "0" },
      { clipPath: "inset(0px round 8px)", "--popup-glide-pin": "1" },
    ]);
    const [glide] = fake.on(shell);
    expect(glide.keyframes).toEqual([
      { transform: "translate(100px, 300px)", width: "220px", height: "40px", borderRadius: "8px" },
      { transform: "translate(100px, 300px)", width: "220px", height: "200px", borderRadius: "8px" },
    ]);
    expect(glide.options).toMatchObject({ duration: MOTION_MS.panel, easing: reveal.options.easing });

    // Floating UI lifts the card: the shell glides again, from the same old bounds.
    drawn = { top: 140 };
    await act(async () => {
      card.style.top = "140px";
      await Promise.resolve();
    });
    const reaimed = fake.on(card).filter((anim) => anim.id === "popup-reveal").at(-1)!;
    expect(glide.cancelled).toBe(true);
    expect(fake.on(shell).at(-1)!.keyframes).toEqual([
      { transform: "translate(100px, 300px)", width: "220px", height: "40px", borderRadius: "8px" },
      { transform: "translate(100px, 140px)", width: "220px", height: "200px", borderRadius: "8px" },
    ]);
    expect(root.querySelectorAll("[data-popup-shell]")).toHaveLength(1);

    reaimed.finish();
    expect(card.style.boxShadow).toBe("0 18px 48px rgba(0, 0, 0, 0.45)");
    expect(shell.isConnected).toBe(false);
  });

  it("keeps the shell while a slowed reveal is still running past the drop time (PR 960 at 6e65e44)", () => {
    const view = render(<Card stage="compact-mid" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.rerender(<Card stage="full" root={root} />);
    const shell = root.querySelector<HTMLElement>("[data-popup-shell]")!;
    const reveal = fake.on(card).find((anim) => anim.id === "popup-reveal")! as unknown as { playState: string; finish: () => void };
    reveal.playState = "running";
    act(() => {
      vi.advanceTimersByTime(MOTION_MS.panel + 150);
    });
    expect(shell.isConnected).toBe(true);
    expect(card.style.boxShadow).toBe("none");
    act(() => reveal.finish());
    expect(shell.isConnected).toBe(false);
    expect(card.style.boxShadow).toBe("0 18px 48px rgba(0, 0, 0, 0.45)");
  });

  it("adds nothing under Reduce motion", () => {
    setReducedMotion(true);
    const view = render(<Card stage="compact-mid" root={root} />);
    view.rerender(<Card stage="full" root={root} />);
    expect(root.querySelector("[data-popup-shell]")).toBeNull();
  });
});

describe("a card that flips to the Node's other side (PR 960 round 6)", () => {
  it("starts from the edge nearest the old bounds, at no size, so clip and shell grow from one line", async () => {
    const { fitInside } = await import("./use-popup-glide");
    // The pill sat 20px above the card's top: the bottom inset ran past the card.
    expect(fitInside({ top: 0, right: 0, bottom: 220, left: 0 }, 220, 200)).toEqual({ top: 0, right: 0, bottom: 200, left: 0 });
    expect(fitInside({ top: 230, right: 10, bottom: 0, left: 10 }, 220, 200)).toEqual({ top: 200, right: 10, bottom: 0, left: 10 });
    // Overlapping bounds are left alone.
    expect(fitInside({ top: 0, right: 0, bottom: 160, left: 0 }, 220, 200)).toEqual({ top: 0, right: 0, bottom: 160, left: 0 });
  });
});
