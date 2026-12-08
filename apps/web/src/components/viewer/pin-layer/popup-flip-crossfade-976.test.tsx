// @vitest-environment jsdom

// Walkthru #976 (sweep at 85fab7b): with the Node near the top, the pill sits
// above the Node but the card opens under it. The old and new bounds don't
// meet, so the clips between them sliced the leaving pill (or card) with a
// hard line and cut its shadow to a box; on the phone the line jumped frame
// to frame. A flip is now one cross-fade on the panel time, with no clip on
// either and no shadow shell.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { MOTION_MS } from "@/lib/motion";
import { apart, usePopupGlide } from "./use-popup-glide";

// The pill sits at 300 to 340, above the Node; the card, when moved, below it.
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
      style={{ position: "absolute", left: 100, top: drawn.top, boxShadow: "0 18px 48px rgba(0, 0, 0, 0.45)" }}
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

function hasClip(anim: { keyframes: Keyframe[] }) {
  return anim.keyframes.some((frame) => "clipPath" in frame);
}

it("tells boxes that meet from boxes that don't", () => {
  const pill = { top: 300, right: 320, bottom: 340, left: 100 };
  expect(apart(pill, { top: 140, right: 320, bottom: 340, left: 100 })).toBe(false);
  expect(apart(pill, { top: 380, right: 320, bottom: 580, left: 100 })).toBe(true);
  expect(apart(pill, { top: 340, right: 320, bottom: 540, left: 100 })).toBe(true);
  expect(apart(pill, { top: 300, right: 600, bottom: 340, left: 330 })).toBe(true);
});

it("grow that flips under the Node: the pill fades out whole and the card fades in whole", async () => {
  const view = render(<Card stage="compact-mid" root={root} />);
  const card = view.getByTestId("pin-popup");
  view.rerender(<Card stage="full" root={root} />);

  // Floating UI moves the card under the Node: the bounds no longer meet.
  drawn = { top: 380 };
  await act(async () => {
    card.style.top = "380px";
    await Promise.resolve();
  });

  const coming = fake.on(card).filter((anim) => anim.id === "popup-reveal");
  expect(coming).toHaveLength(1);
  expect(coming[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  expect(coming[0].options).toMatchObject({ duration: MOTION_MS.panel });
  expect(fake.on(card).some(hasClip)).toBe(false);

  // No shell: the card draws its own shadow again.
  expect(root.querySelector("[data-popup-shell]")).toBeNull();
  expect(card.style.boxShadow).toBe("0 18px 48px rgba(0, 0, 0, 0.45)");

  const ghost = root.querySelector<HTMLElement>("[data-exit-ghost]")!;
  expect(ghost).not.toBeNull();
  const leaving = fake.on(ghost);
  expect(leaving).toHaveLength(1);
  expect(leaving[0].keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
  expect(leaving[0].options).toMatchObject({ duration: MOTION_MS.panel, fill: "forwards" });

  leaving[0].finish();
  expect(ghost.isConnected).toBe(false);
});

it("later moves don't bring a clip back once it has flipped", async () => {
  const view = render(<Card stage="compact-mid" root={root} />);
  const card = view.getByTestId("pin-popup");
  view.rerender(<Card stage="full" root={root} />);
  drawn = { top: 380 };
  await act(async () => {
    card.style.top = "380px";
    await Promise.resolve();
  });
  drawn = { top: 200 };
  await act(async () => {
    card.style.top = "200px";
    await Promise.resolve();
  });
  expect(fake.on(card).filter((anim) => anim.id === "popup-reveal")).toHaveLength(1);
  expect(fake.on(card).some(hasClip)).toBe(false);
});

it("fold that flips back above the Node: the card's copy fades out whole and the pill fades in whole", async () => {
  drawn = { top: 380 };
  const view = render(<Card stage="full" root={root} />);
  const card = view.getByTestId("pin-popup");
  view.rerender(<Card stage="compact-mid" root={root} />);
  drawn = { top: 300 };
  await act(async () => {
    card.style.top = "300px";
    await Promise.resolve();
  });

  expect(fake.on(card).some(hasClip)).toBe(false);
  expect(fake.on(card).filter((anim) => anim.id === "popup-reveal").at(-1)!.keyframes).toEqual([
    { opacity: 0 },
    { opacity: 1 },
  ]);
  const ghost = root.querySelector<HTMLElement>("[data-exit-ghost]")!;
  expect(fake.on(ghost).some(hasClip)).toBe(false);
  expect(fake.on(ghost).at(-1)!.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
});

it("a grow on the same side still glides its clip", async () => {
  const view = render(<Card stage="compact-mid" root={root} />);
  const card = view.getByTestId("pin-popup");
  view.rerender(<Card stage="full" root={root} />);
  drawn = { top: 140 };
  await act(async () => {
    card.style.top = "140px";
    await Promise.resolve();
  });
  expect(fake.on(card).filter((anim) => anim.id === "popup-reveal").every(hasClip)).toBe(true);
});
