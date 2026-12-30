// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { EASE_IN, MOTION_MS } from "@/lib/motion";
import { usePopupGlide } from "./use-popup-glide";

// Where the fake card is drawn: its top is set by each test; it is 40px
// tall as a small card and 200px once it shows a body.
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
      data-testid="pin-popup"
      data-pin-id="n1"
    >
      <header>Tag</header>
      {stage === "full" ? <section>Notes</section> : null}
      <input className="hidden" />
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

const clipFrames = (node: Element) =>
  fake.on(node).filter((anim) => anim.id === "popup-reveal").map((anim) => anim.keyframes);

describe("the Node card opens to its new size instead of jumping (KAL-865)", () => {
  it("fades in when it opens, on the menu time", () => {
    const { getByTestId } = render(<Card stage="compact-mid" root={root} />);
    const [fade] = fake.on(getByTestId("pin-popup"));
    expect(fade.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fade.options.duration).toBe(MOTION_MS.menu);
  });

  it("keeps the old bounds and folds the clip away as the card grows, then re-aims it when Floating UI moves the card", async () => {
    const view = render(<Card stage="compact-mid" root={root} />);
    const card = view.getByTestId("pin-popup");
    // The taller card, still at its old top (Floating UI has not moved it yet).
    view.rerender(<Card stage="full" root={root} />);
    expect(clipFrames(card)[0]).toEqual([
      { clipPath: "inset(-90px -90px 160px -90px round 8px)" },
      { clipPath: "inset(-90px round 8px)" },
    ]);
    const reveal = fake.on(card).find((anim) => anim.id === "popup-reveal")!;
    expect(reveal.options.duration).toBe(MOTION_MS.panel);

    // Floating UI lifts the card so its bottom edge stays by the Node.
    drawn = { top: 140 };
    await act(async () => {
      card.style.transform = "translate(100px, 140px)";
      await Promise.resolve();
    });
    expect(clipFrames(card).at(-1)).toEqual([
      { clipPath: "inset(160px -90px -90px -90px round 8px)" },
      { clipPath: "inset(-90px round 8px)" },
    ]);
    expect(reveal.cancelled).toBe(true);
  });

  it("fades the new body in on the panel time, leaving the hidden inputs alone", () => {
    const view = render(<Card stage="compact-mid" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.rerender(<Card stage="full" root={root} />);
    const section = card.querySelector("section")!;
    expect(fake.on(section)[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fake.on(section)[0].options.duration).toBe(MOTION_MS.panel);
    expect(fake.on(card.querySelector("input")!)).toHaveLength(0);
    // The header stays through the change, so it does not blink.
    expect(fake.on(card.querySelector("header")!)).toHaveLength(0);
  });

  it("stays drawn, lifeless, while it fades out on the menu exit time when it closes", async () => {
    const view = render(<Card stage="compact-mid" root={root} />);
    const card = view.getByTestId("pin-popup");
    view.unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(card.parentNode).toBe(root);
    expect(card.hasAttribute("data-testid")).toBe(false);
    expect(card.hasAttribute("data-pin-id")).toBe(false);
    expect(card.getAttribute("aria-hidden")).toBe("true");
    expect(card.hasAttribute("inert")).toBe(true);
    const fade = fake.on(card).at(-1)!;
    expect(fade.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(fade.options).toMatchObject({ duration: MOTION_MS.menuExit, easing: EASE_IN });
    fade.finish();
    expect(card.isConnected).toBe(false);
  });

  it("changes at once under Reduce motion", async () => {
    setReducedMotion(true);
    const view = render(<Card stage="compact-mid" root={root} />);
    view.rerender(<Card stage="full" root={root} />);
    view.unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(fake.calls).toHaveLength(0);
    expect(root.childElementCount).toBe(0);
  });

  it("is on the real Node card", () => {
    const popup = readFileSync(path.resolve(__dirname, "./popup.tsx"), "utf8");
    expect(popup).toContain("usePopupGlide(stage, popupScale, portalRoot)");
    expect(popup).toContain("ref={setCardRef}");
  });
});
