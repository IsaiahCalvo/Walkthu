// @vitest-environment jsdom

// #959 (Codex, third look at PR 960): the live Node card has a shadow, so its
// clip runs the shadowed path: the still edges sit on the card (0px, so its
// round corners show while a shell carries the shadow) and the keyframes
// carry --popup-glide-pin, which keeps the clip on the main thread with the
// shell. popup-glide.test.tsx and popup-width-glide.test.tsx cover a card with
// no shadow; this file pins the same grows and re-aims with one.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { EASE_OUT, MOTION_MS } from "@/lib/motion";
import { GLIDE_PIN, usePopupGlide } from "./use-popup-glide";
import { POPUP_CARD_CLASS, POPUP_CARD_STAGE_CLASS } from "./popup-styles";

const SHADOW = "0 18px 48px rgba(0, 0, 0, 0.45)";

let drawn = { left: 100, top: 300 };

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

// The width grow: the 160px pill becomes the 220px card.
function WideCard({ stage, root }: { stage: "compact-pill" | "compact-mid"; root: HTMLElement }) {
  const setRef = usePopupGlide(stage, 1, root);
  return (
    <div
      ref={(node) => {
        setRef(node);
        if (node) {
          node.getBoundingClientRect = () => {
            const pill = node.dataset.popupStage === "compact-pill";
            const width = pill ? 160 : 220;
            const height = pill ? 40 : 120;
            return { left: drawn.left, top: 300, width, height, right: drawn.left + width, bottom: 300 + height } as DOMRect;
          };
        }
      }}
      style={{ boxShadow: SHADOW }}
      data-testid="pin-popup"
      data-popup-stage={stage}
      className={`${POPUP_CARD_CLASS} ${POPUP_CARD_STAGE_CLASS[stage]}`}
    >
      {stage === "compact-pill" ? <header>Pill</header> : <section>Card body</section>}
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
  drawn = { left: 100, top: 300 };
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
    drawn = { left: 100, top: 140 };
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

  it("width grow: the 160px pill opens to the 220px card, then re-aims when Floating UI centres it", async () => {
    const view = render(<WideCard stage="compact-pill" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.rerender(<WideCard stage="compact-mid" root={root} />);
    const [first] = reveals(card);
    expect(first.keyframes).toEqual([
      { clipPath: "inset(0px 60px 80px 0px round 20px)", "--popup-glide-pin": "0" },
      { clipPath: "inset(0px round 8px)", "--popup-glide-pin": "1" },
    ]);
    expect(first.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });

    // Floating UI centres the card on the Node: 30px further left.
    drawn = { left: 70, top: 300 };
    await act(async () => {
      card.style.transform = "translate(70px, 300px)";
      await Promise.resolve();
    });
    const last = reveals(card).at(-1)!;
    expect(last.keyframes).toEqual([
      { clipPath: "inset(0px 30px 80px 30px round 20px)", "--popup-glide-pin": "0" },
      { clipPath: "inset(0px round 8px)", "--popup-glide-pin": "1" },
    ]);
    expect(first.cancelled).toBe(true);
  });
});
