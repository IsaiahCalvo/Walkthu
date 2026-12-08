// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { EASE_OUT, MOTION_MS } from "./motion";
import {
  PANEL_FOLLOW_ID,
  beginPanelGlide,
  followPanelGlides,
  panelGlideFollowing,
  panelGlideRestingRect,
  rebasePanelGlideFollow,
} from "./panel-glide";

// Walkthu #932: on painted frames the Node card held still for two frames
// while its Node glided (script was busy mounting Notes), then jumped. The
// card now glides with its Node on the same timeline.

type Box = { left: number; top: number; width: number; height: number };

function placed(node: HTMLElement, place: () => Box) {
  node.getBoundingClientRect = () => {
    const { left, top, width, height } = place();
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect;
  };
  return node;
}

let fake: ReturnType<typeof installFakeAnimations>;
let scope: HTMLElement;
let room = 0;
let stops: Array<() => void> = [];

beforeEach(() => {
  setReducedMotion(false);
  fake = installFakeAnimations();
  scope = document.createElement("div");
  document.body.appendChild(scope);
  room = 0;
});

afterEach(() => {
  stops.forEach((stop) => stop());
  stops = [];
  fake.restore();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function el(attrs: Record<string, string>, parent: HTMLElement = scope) {
  const node = document.createElement("div");
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  parent.appendChild(node);
  return node;
}

/** A drawing whose Node sits 300px into a layer the panel shifts left by half its room. */
function drawingWithCard() {
  const viewport = placed(el({ "data-panel-glide": "clip" }), () => ({ left: 0, top: 0, width: 1000 - room, height: 700 }));
  const layer = el({ "data-panel-glide-layer": "" }, viewport);
  placed(layer, () => ({ left: 100 - room / 2, top: 50, width: 800, height: 600 }));
  const node = placed(el({}, layer), () => ({ left: 400 - room / 2, top: 300, width: 22, height: 22 }));
  // The card sits in the portal, outside the drawing. Its script place (`cardAt`)
  // only changes when a test says the script ran.
  const cardAt = { left: 440, top: 260 };
  const card = placed(el({}, document.body), () => ({ ...cardAt, width: 300, height: 200 }));
  stops.push(followPanelGlides(card, node));
  return { layer, node, card, cardAt };
}

describe("a Node card glides with its Node (#932)", () => {
  it("starts on the drawing's timeline, from where it was to its Node's new place", () => {
    const { card } = drawingWithCard();
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    const [anim] = fake.on(card);
    // The script hasn't placed the card yet: it is drawn where it was, and
    // glides 190px left with its Node.
    expect(anim.keyframes).toEqual([{ translate: "0px 0px" }, { translate: "-190px 0px" }]);
    expect(anim.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT, id: PANEL_FOLLOW_ID });
    expect(panelGlideFollowing(card)).toBe(true);
  });

  it("keeps the same path when the script places the card mid-glide", () => {
    const { card, cardAt } = drawingWithCard();
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    const [first] = fake.on(card);
    first.currentTime = 70;
    // The script puts the card where the Node rests.
    cardAt.left = 250;
    rebasePanelGlideFollow(card);
    const [next] = fake.on(card);
    expect(first.cancelled).toBe(true);
    // From where it started (440) to the new place (250), 70 ms in.
    expect(next.keyframes).toEqual([{ translate: "190px 0px" }, { translate: "0px 0px" }]);
    expect(next.currentTime).toBe(70);
  });

  it("re-aims the running glide in place, keeping its time, and only when the place moved", () => {
    const { card, cardAt } = drawingWithCard();
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    const [anim] = fake.on(card);
    const setKeyframes = vi.fn();
    (anim as unknown as { effect: unknown }).effect = { setKeyframes };
    // Script re-places the card each frame; the place moves once.
    cardAt.left = 250;
    rebasePanelGlideFollow(card);
    rebasePanelGlideFollow(card);
    expect(setKeyframes).toHaveBeenCalledTimes(1);
    expect(setKeyframes).toHaveBeenCalledWith([{ translate: "190px 0px" }, { translate: "0px 0px" }]);
    expect(fake.on(card)).toEqual([anim]);
  });

  it("takes the drawing's start time once it is known, so a busy page never holds it back", async () => {
    // Each glide waits for its start time, as on a busy page: the drawing's
    // starts on the compositor while the card's still waits.
    type Pending = { startTime: number | null; playState: string; ready: Promise<void>; start: (at: number) => void };
    const proto = HTMLElement.prototype as unknown as { animate: (...args: unknown[]) => Pending };
    const fakeAnimate = proto.animate;
    proto.animate = function (this: HTMLElement, ...args: unknown[]) {
      const anim = fakeAnimate.apply(this, args);
      anim.startTime = null;
      anim.playState = "running";
      anim.ready = new Promise<void>((resolve) => {
        anim.start = (at) => {
          anim.startTime = at;
          resolve();
        };
      });
      return anim;
    };
    const { card, layer } = drawingWithCard();
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    const [lead] = fake.on(layer) as unknown as Pending[];
    const [follow] = fake.on(card) as unknown as Pending[];
    expect(lead).toBeTruthy();
    expect(follow.startTime).toBeNull();
    lead.start(1234);
    await lead.ready;
    expect(follow.startTime).toBe(1234);
  });

  it("starts the card and the drawing on this frame's time, never waiting on the compositor", () => {
    // A re-aim while the card's glide still waits for its start sent it
    // back to waiting, and the card held its old place on screen as the
    // drawing moved on (#932, c33afdd trace). Both now start at once.
    type Pending = { startTime: number | null; playState: string };
    const proto = HTMLElement.prototype as unknown as { animate: (...args: unknown[]) => Pending };
    const fakeAnimate = proto.animate;
    proto.animate = function (this: HTMLElement, ...args: unknown[]) {
      const anim = fakeAnimate.apply(this, args);
      anim.startTime = null;
      anim.playState = "running";
      return anim;
    };
    const timeline = Object.getOwnPropertyDescriptor(document, "timeline");
    Object.defineProperty(document, "timeline", { configurable: true, value: { currentTime: 4321 } });
    try {
      const { card, layer } = drawingWithCard();
      const glide = beginPanelGlide(scope)!;
      room = 380;
      glide.play();
      const [lead] = fake.on(layer) as unknown as Pending[];
      const [follow] = fake.on(card) as unknown as Pending[];
      expect(lead.startTime).toBe(4321);
      expect(follow.startTime).toBe(4321);
    } finally {
      if (timeline) Object.defineProperty(document, "timeline", timeline);
      else delete (document as unknown as { timeline?: unknown }).timeline;
    }
  });

  it("holds beside its Node when the glide ends before script places it, then lets go", () => {
    const { card, cardAt } = drawingWithCard();
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    const [anim] = fake.on(card);
    expect(anim.options).toMatchObject({ fill: "forwards" });
    // Script is still busy as the glide ends: the card keeps its last frame.
    anim.finish();
    expect(anim.cancelled).toBe(false);
    expect(panelGlideFollowing(card)).toBe(true);
    // Script places the card beside its Node: the held glide is let go.
    cardAt.left = 250;
    (anim as unknown as { playState: string }).playState = "finished";
    rebasePanelGlideFollow(card);
    expect(anim.cancelled).toBe(true);
    expect(fake.on(card)).toEqual([]);
  });

  it("lets go at the end once script placed it mid-glide", () => {
    const { card, cardAt } = drawingWithCard();
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    cardAt.left = 250;
    rebasePanelGlideFollow(card);
    const [anim] = fake.on(card);
    anim.finish();
    expect(anim.cancelled).toBe(true);
    expect(panelGlideFollowing(card)).toBe(false);
  });

  it("follows a refit of the drawing in the same frame", async () => {
    const { layer, card } = drawingWithCard();
    let extra = 0;
    placed(layer.firstElementChild as HTMLElement, () => ({ left: 400 - room / 2 - extra, top: 300, width: 22, height: 22 }));
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    // The viewer refits the page to its new width before the frame paints.
    // The layer's glide is at its start: drawn 190px right of its rest.
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (target: Element) =>
        (target === layer ? { translate: "190px 0px", scale: "1" } : { translate: "none", scale: "none" }) as CSSStyleDeclaration,
    );
    extra = 40;
    layer.style.transform = "translate(-40px, 0px)";
    await Promise.resolve();
    const [anim] = fake.on(card);
    expect(anim.keyframes).toEqual([{ translate: "0px 0px" }, { translate: "-230px 0px" }]);
  });

  it("goes on from where it is drawn when the refit lands late", async () => {
    const { layer, card } = drawingWithCard();
    let extra = 0;
    placed(layer.firstElementChild as HTMLElement, () => ({ left: 400 - room / 2 - extra, top: 300, width: 22, height: 22 }));
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    // 120 ms in, the layer is drawn 40px right of its rest and the card
    // 150px left of where it started, on the same path.
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (target: Element) =>
        (target === layer ? { translate: "40px 0px", scale: "1" } : { translate: "none", scale: "none" }) as CSSStyleDeclaration,
    );
    (card as HTMLElement).getBoundingClientRect = () =>
      ({ left: 290, top: 260, width: 300, height: 200, right: 590, bottom: 460, x: 290, y: 260, toJSON() {} }) as DOMRect;
    const drawnCard = card.getBoundingClientRect.bind(card);
    extra = 60;
    layer.style.transform = "translate(-60px, 0px)";
    // Script hasn't moved the card: once its glide stops, it sits at 440.
    card.getBoundingClientRect = () => {
      const rect = drawnCard();
      return fake.on(card).length ? rect : ({ ...rect, left: 440, x: 440, right: 740 } as DOMRect);
    };
    await Promise.resolve();
    const anims = fake.on(card);
    const anim = anims[anims.length - 1];
    // From where it is drawn (290) to its Node's new rest plus the same gap:
    // the Node was drawn at 250 (210 + 40) and now rests at 150, so 100px on.
    expect(anim.keyframes).toEqual([{ translate: "-150px 0px" }, { translate: "-250px 0px" }]);
  });

  it("does nothing for a card whose Node did not move", () => {
    const viewport = placed(el({ "data-panel-glide": "clip" }), () => ({ left: 0, top: 0, width: 1000 - room, height: 700 }));
    const layer = el({ "data-panel-glide-layer": "" }, viewport);
    const node = placed(el({}, layer), () => ({ left: 400, top: 300, width: 22, height: 22 }));
    const card = placed(el({}, document.body), () => ({ left: 440, top: 260, width: 300, height: 200 }));
    stops.push(followPanelGlides(card, node));
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    expect(fake.on(card)).toEqual([]);
    expect(panelGlideFollowing(card)).toBe(false);
  });

  it("stops following once its card closes", () => {
    const { card, node } = drawingWithCard();
    stops.forEach((stop) => stop());
    stops = [];
    const glide = beginPanelGlide(scope)!;
    room = 380;
    glide.play();
    expect(fake.on(card)).toEqual([]);
    expect(node.isConnected).toBe(true);
  });
});

describe("panelGlideRestingRect", () => {
  it("takes the layer glide's translate and scale off a node's drawn box", () => {
    const viewport = placed(el({ "data-panel-glide": "clip" }), () => ({ left: 0, top: 0, width: 600, height: 700 }));
    const layer = el({ "data-panel-glide-layer": "" }, viewport);
    const node = placed(el({}, layer), () => ({ left: 310, top: 110, width: 44, height: 44 }));
    // The layer's corner is at 0,0 (jsdom: no offset parent). A glide drawn
    // 100px right and twice as big puts a node resting at (105, 55) at (310, 110).
    layer.animate([{ translate: "100px 0px", scale: "2" }, { translate: "0px 0px", scale: "1" }], { id: "panel-glide" });
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (target: Element) =>
        (target === layer ? { translate: "100px 0px", scale: "2" } : { translate: "none", scale: "none" }) as CSSStyleDeclaration,
    );
    expect(panelGlideRestingRect(node)).toEqual({ left: 105, top: 55, right: 127, bottom: 77, width: 22, height: 22 });
  });

  it("is the drawn box when no glide plays", () => {
    const layer = el({ "data-panel-glide-layer": "" });
    const node = placed(el({}, layer), () => ({ left: 10, top: 20, width: 22, height: 22 }));
    expect(panelGlideRestingRect(node)).toMatchObject({ left: 10, top: 20, width: 22, height: 22 });
  });
});
