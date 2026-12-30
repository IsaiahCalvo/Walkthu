// @vitest-environment jsdom

// #959 (Codex, third look at PR 960): the live Node card has a shadow, so its
// clip runs the shadowed path: the still edges sit on the card (0px, so its
// round corners show while a shell carries the shadow) and the keyframes
// carry --popup-glide-pin, which keeps the clip on the main thread with the
// shell. popup-glide.test.tsx covers a card with no shadow; this file
// pins the same grow and re-aim with one.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { EASE_OUT, MOTION_MS } from "@/lib/motion";
import { GLIDE_PIN, usePopupGlide } from "./use-popup-glide";

const SHADOW = "0 18px 48px rgba(0, 0, 0, 0.45)";

let drawn = { top: 300 };

// The height grow: 40px tall as a small card, 200px once it shows a body.
function TallCard({ stage, root }: { stage: string; root: HTMLElement }) {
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
      style={{ position: "absolute", boxShadow: SHADOW }}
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

const reveals = (node: Element) => fake.on(node).filter((anim) => anim.id === "popup-reveal");

describe("a card with a shadow grows on the shadowed clip path (#959)", () => {
  it("the pin is a custom property, so it paints nothing", () => {
    expect(GLIDE_PIN).toBe("--popup-glide-pin");
  });

  it("height grow: the body opens from the old bounds, then re-aims when Floating UI lifts the card", async () => {
    const view = render(<TallCard stage="compact-mid" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.rerender(<TallCard stage="full" root={root} />);
    const [first] = reveals(card);
    expect(first.keyframes).toEqual([
      { clipPath: "inset(0px 0px 160px 0px round 8px)", "--popup-glide-pin": "0" },
      { clipPath: "inset(0px round 8px)", "--popup-glide-pin": "1" },
    ]);
    expect(first.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });

    // Floating UI lifts the card so its bottom edge stays by the Node.
    drawn = { top: 140 };
    await act(async () => {
      card.style.transform = "translate(100px, 140px)";
      await Promise.resolve();
    });
    const last = reveals(card).at(-1)!;
    expect(last.keyframes).toEqual([
      { clipPath: "inset(160px 0px 0px 0px round 8px)", "--popup-glide-pin": "0" },
      { clipPath: "inset(0px round 8px)", "--popup-glide-pin": "1" },
    ]);
    expect(last.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });
    expect(first.cancelled).toBe(true);
  });
});
