// @vitest-environment jsdom

// PR 960 round 2 (tester): on a grow the card's moving sides start at the
// pill's old bounds, so the card's own clip cut its shadow into a hard band
// the width of the pill. While it glides the shadow comes from a lifeless
// copy under the card, clipped the same way, in a layer whose drop-shadow is
// the card's shadow; the card draws none until both stop together.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { MOTION_MS } from "@/lib/motion";
import { dropShadowFromBoxShadow, usePopupGlide } from "./use-popup-glide";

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
  it("turns a box-shadow into the same drop-shadow, scaled to the screen", () => {
    expect(dropShadowFromBoxShadow("rgba(0, 0, 0, 0.45) 0px 18px 48px 0px")).toBe(
      "drop-shadow(0px 18px 24px rgba(0, 0, 0, 0.45))",
    );
    expect(dropShadowFromBoxShadow("0 18px 48px rgba(0, 0, 0, 0.45)", 0.5)).toBe(
      "drop-shadow(0px 9px 12px rgba(0, 0, 0, 0.45))",
    );
    // drop-shadow's blur is a standard deviation: half the box-shadow's
    // number draws the same shadow (checked side by side in Chromium).
    // Two shadows; a ring and an inset one are not shadows to carry.
    expect(
      dropShadowFromBoxShadow("rgb(1, 2, 3) 0px 0px 0px 1px, rgba(0, 0, 0, 0.2) 0px 4px 8px 0px, rgb(0, 0, 0) 0px 2px 4px 0px inset"),
    ).toBe("drop-shadow(0px 4px 4px rgba(0, 0, 0, 0.2))");
    expect(dropShadowFromBoxShadow("none")).toBeNull();
    expect(dropShadowFromBoxShadow("")).toBeNull();
  });

  it("draws the shadow from a copy clipped like the card, under it, and hands it back on the same frame", async () => {
    const view = render(<Card stage="compact-mid" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.rerender(<Card stage="full" root={root} />);

    const layer = root.querySelector<HTMLElement>("[data-popup-shade]")!;
    expect(layer).not.toBeNull();
    expect(layer.style.filter).toContain("drop-shadow(0px 18px 24px");
    // No size of its own: the filter covers only the copy and its shadow.
    expect([layer.style.width, layer.style.height]).toEqual(["0px", "0px"]);
    expect(layer.style.pointerEvents).toBe("none");
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    // Under the card: before it in the layer, on the card's z-index.
    expect(layer.style.zIndex).toBe("10");
    expect(layer.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const copy = layer.firstElementChild as HTMLElement;
    expect(copy.childElementCount).toBe(0);
    expect(copy.hasAttribute("data-testid")).toBe(false);
    expect(copy.hasAttribute("data-pin-id")).toBe(false);
    expect(copy.hasAttribute("data-exit-ghost")).toBe(false);
    expect(copy.style.boxShadow).toBe("none");

    const reveal = fake.on(card).find((anim) => anim.id === "popup-reveal")!;
    // The still sides sit on the card's edge so its round corners show.
    expect(reveal.keyframes).toEqual([
      { clipPath: "inset(0px 0px 160px 0px round 8px)" },
      { clipPath: "inset(0px round 8px)" },
    ]);
    const [clip] = fake.on(copy);
    expect(clip.keyframes).toEqual(reveal.keyframes);
    expect(clip.options).toMatchObject({ duration: MOTION_MS.panel, easing: reveal.options.easing });
    // The card draws no shadow of its own meanwhile, and none is animated.
    expect(card.style.boxShadow).toBe("none");
    expect(fake.on(card).filter((anim) => anim.keyframes.some((frame) => "boxShadow" in frame))).toHaveLength(0);

    // Floating UI moves the card: the copy is clipped again, from the same place.
    drawn = { top: 140 };
    await act(async () => {
      card.style.top = "140px";
      await Promise.resolve();
    });
    const reaimed = fake.on(card).filter((anim) => anim.id === "popup-reveal").at(-1)!;
    expect(clip.cancelled).toBe(true);
    expect(fake.on(copy).at(-1)!.keyframes).toEqual(reaimed.keyframes);
    expect(copy.style.top).toBe("140px");
    expect(root.querySelectorAll("[data-popup-shade]")).toHaveLength(1);

    reaimed.finish();
    expect(card.style.boxShadow).toBe("0 18px 48px rgba(0, 0, 0, 0.45)");
    expect(layer.isConnected).toBe(false);
  });

  it("adds nothing under Reduce motion", () => {
    setReducedMotion(true);
    const view = render(<Card stage="compact-mid" root={root} />);
    view.rerender(<Card stage="full" root={root} />);
    expect(root.querySelector("[data-popup-shade]")).toBeNull();
  });
});
