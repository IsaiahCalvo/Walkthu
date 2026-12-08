// @vitest-environment jsdom

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { EASE_OUT, MOTION_MS } from "@/lib/motion";
import { usePopupGlide } from "./use-popup-glide";
import { POPUP_CARD_CLASS, POPUP_CARD_STAGE_CLASS } from "./popup-styles";

// #911: the Node card's width no longer animates between the pill (160px,
// fully round) and the card (220px, 8px corners). It changes at once and the
// card opens from the pill's bounds on a clip glide, the round ends turning
// into the card's corners, while the new body fades in, all on the panel
// time. Floating UI centres the wider card on its Node a moment later; the
// clip is re-aimed from the same old bounds then.

let place = { left: 100 };

function Card({ stage, root }: { stage: "compact-pill" | "compact-mid"; root: HTMLElement }) {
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
            return { left: place.left, top: 300, width, height, right: place.left + width, bottom: 300 + height } as DOMRect;
          };
        }
      }}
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
  document.body.appendChild(root);
  place = { left: 100 };
});

afterEach(() => {
  cleanup();
  fake.restore();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const reveals = (node: Element) => fake.on(node).filter((anim) => anim.id === "popup-reveal");

describe("the Node card grows from the pill on a clip glide, never a width transition (#911)", () => {
  it("the stage classes change the width at once: no width transition on the card", () => {
    // Colour and opacity may still transition (suite rules); width and
    // transition-all never do.
    expect(POPUP_CARD_CLASS).not.toMatch(/transition-\[[^\]]*\bwidth\b[^\]]*\]|transition-all/);
    expect("transition-opacity").not.toMatch(/transition-\[[^\]]*\bwidth\b[^\]]*\]|transition-all/);
    expect("transition-[width]").toMatch(/transition-\[[^\]]*\bwidth\b[^\]]*\]|transition-all/);
    expect(POPUP_CARD_STAGE_CLASS["compact-pill"]).toContain("w-[160px]");
    expect(POPUP_CARD_STAGE_CLASS["compact-mid"]).toContain("w-[220px]");
  });

  it("opens from the pill's bounds and round ends to the card's, on the panel time, and re-aims when Floating UI centres it", async () => {
    const view = render(<Card stage="compact-pill" root={root} />);
    const card = view.getByTestId("pin-popup");
    // The wider, taller card, still at the pill's left (not yet re-centred).
    view.rerender(<Card stage="compact-mid" root={root} />);
    const [first] = reveals(card);
    expect(first.keyframes).toEqual([
      { clipPath: "inset(-90px 60px 80px -90px round 20px)" },
      { clipPath: "inset(-90px round 8px)" },
    ]);
    expect(first.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });

    // Floating UI centres the card on the Node: 30px further left.
    place = { left: 70 };
    await act(async () => {
      card.style.transform = "translate(70px, 300px)";
      await Promise.resolve();
    });
    const last = reveals(card).at(-1)!;
    expect(last.keyframes).toEqual([
      { clipPath: "inset(-90px 30px 80px 30px round 20px)" },
      { clipPath: "inset(-90px round 8px)" },
    ]);
    expect(last.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });
    expect(first.cancelled).toBe(true);
  });

  it("fades the new body in on the panel time", () => {
    const view = render(<Card stage="compact-pill" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.rerender(<Card stage="compact-mid" root={root} />);
    const [fade] = fake.on(card.querySelector("section")!);
    expect(fade.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fade.options.duration).toBe(MOTION_MS.panel);
  });

  it("card back to pill: a lifeless copy of the card folds from its bounds to the pill's while it fades, and is gone after", async () => {
    const view = render(<Card stage="compact-mid" root={root} />);
    const card = view.getByTestId("pin-popup");
    // Clearing the title: the card becomes the pill at once.
    view.rerender(<Card stage="compact-pill" root={root} />);
    expect(reveals(card)).toHaveLength(0);
    const ghost = root.querySelector<HTMLElement>("[data-exit-ghost]")!;
    expect(ghost).not.toBeNull();
    expect(ghost.getAttribute("data-testid")).toBeNull();
    expect(ghost.getAttribute("aria-hidden")).toBe("true");
    expect(ghost.hasAttribute("inert")).toBe(true);
    expect(ghost.querySelector("section")?.textContent).toBe("Card body");
    const folds = () => fake.on(ghost).filter((anim) => anim.id === "popup-fold");
    const [first] = folds();
    expect(first.keyframes).toEqual([
      { clipPath: "inset(-90px round 8px)", opacity: 1 },
      { clipPath: "inset(0px 60px 80px 0px round 20px)", opacity: 0 },
    ]);
    expect(first.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });

    // Floating UI centres the pill on the Node: 30px further right.
    place = { left: 130 };
    await act(async () => {
      card.style.transform = "translate(130px, 300px)";
      await Promise.resolve();
    });
    expect(folds().at(-1)!.keyframes).toEqual([
      { clipPath: "inset(-90px round 8px)", opacity: 1 },
      { clipPath: "inset(0px 30px 80px 30px round 20px)", opacity: 0 },
    ]);
    expect(first.cancelled).toBe(true);

    act(() => {
      vi.advanceTimersByTime(MOTION_MS.panel + 100);
    });
    expect(root.querySelector("[data-exit-ghost]")).toBeNull();
  });

  it("changes at once under Reduce motion", () => {
    setReducedMotion(true);
    const view = render(<Card stage="compact-pill" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.rerender(<Card stage="compact-mid" root={root} />);
    expect(reveals(card)).toHaveLength(0);
    view.rerender(<Card stage="compact-pill" root={root} />);
    expect(root.querySelector("[data-exit-ghost]")).toBeNull();
  });
});
