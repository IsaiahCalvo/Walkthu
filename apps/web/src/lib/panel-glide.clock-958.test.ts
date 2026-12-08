// @vitest-environment jsdom
// Walkthru #958, tester on 963: closing Pages, the panel's edge left on time
// but the drawing held its old place for a frame or two, so a band of empty
// ground opened between them. The drawing's glide waited for the compositor
// to start it, and the viewer's refit started it anew, waiting again. The
// panel's own slide is a CSS transition that the browser starts a frame
// later. Now every glide and the panel's slide run on one clock, this
// frame's time, and a refit that lands a frame late re-aims the drawing on
// that same clock instead of starting its curve over (recheck at 04c888d).
// The drawing's clip no longer hides the strip under the left rail: the
// rail draws over it, and a clip-path glide lagged the rail on busy frames.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { PANEL_FOLLOW_ID, PANEL_GLIDE_ID, beginPanelGlide, easeOutAt, followPanelGlides } from "./panel-glide";

type Box = { left: number; top: number; width: number; height: number };
type Clocked = { id?: string; startTime?: number | null; playState?: string; keyframes?: Keyframe[] };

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
let frames: FrameRequestCallback[] = [];
const timeline = Object.getOwnPropertyDescriptor(document, "timeline");

function setTime(currentTime: number) {
  Object.defineProperty(document, "timeline", { configurable: true, value: { currentTime } });
}

beforeEach(() => {
  setReducedMotion(false);
  fake = installFakeAnimations();
  scope = document.createElement("div");
  document.body.appendChild(scope);
  room = 0;
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  setTime(1000);
});

afterEach(() => {
  fake.restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (timeline) Object.defineProperty(document, "timeline", timeline);
  else delete (document as unknown as { timeline?: unknown }).timeline;
  document.body.innerHTML = "";
});

/** Runs the callbacks waiting for the next frame, as the browser would. */
function runFrame(time: number) {
  const waiting = frames;
  frames = [];
  waiting.forEach((callback) => callback(time));
}

function el(attrs: Record<string, string>, parent: HTMLElement = scope) {
  const node = document.createElement("div");
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  parent.appendChild(node);
  return node;
}

/** A Pages-like panel whose slide is a CSS transition, and a drawing beside it. */
function pagesAndDrawing() {
  const panel = el({ "data-panel-glide-sync": "" });
  const slide: Clocked = { id: "", startTime: null, playState: "running" };
  panel.getAnimations = () => [slide as unknown as Animation];
  const viewport = placed(el({ "data-panel-glide": "clip" }), () => ({ left: 368 - room, top: 0, width: 900 + room, height: 700 }));
  const layer = placed(el({ "data-panel-glide-layer": "" }, viewport), () => ({ left: 400 - room, top: 40, width: 800, height: 600 }));
  return { slide, layer };
}

/** The drawn box of a layer resting at `rest` under a glide's translate and scale (origin 0 0). */
function drawnAt(rest: Box, translate: string, scale: string) {
  const [x, y] = translate.split(/\s+/).map((part) => Number.parseFloat(part));
  const k = Number.parseFloat(scale);
  return { left: x + k * rest.left, top: y + k * rest.top, width: k * rest.width, height: k * rest.height };
}

/** A keyframe pair's values `progress` of the way along (each runs straight between them). */
function between(frames: Keyframe[], progress: number) {
  const [from, to] = frames.map((frame) => ({
    t: String(frame.translate).split(/\s+/).map((part) => Number.parseFloat(part)),
    k: Number.parseFloat(String(frame.scale ?? "1")),
  }));
  const at = (a: number, b: number) => a + (b - a) * progress;
  return {
    translate: `${at(from.t[0], to.t[0])}px ${at(from.t[1] ?? 0, to.t[1] ?? 0)}px`,
    scale: `${at(from.k, to.k)}`,
  };
}

describe("the drawing and the panel's slide leave together (#958)", () => {
  it("starts the drawing's glide and the panel's slide on this frame's time at once", () => {
    const { slide, layer } = pagesAndDrawing();
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    const [drawing] = fake.on(layer) as unknown as Clocked[];
    expect(drawing.startTime).toBe(1000);
    expect(slide.startTime).toBe(1000);
  });

  it("keeps them on that clock: nothing moves either onto a later frame's time", () => {
    const { slide, layer } = pagesAndDrawing();
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    runFrame(1016);
    const [drawing] = fake.on(layer) as unknown as Clocked[];
    expect(drawing.startTime).toBe(1000);
    expect(slide.startTime).toBe(1000);
  });

  it("re-aims the drawing on the same clock when the refit lands a frame late", async () => {
    const { layer } = pagesAndDrawing();
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    // A frame on, the glide is that far along its curve: drawn 320px right
    // of its rest, less that share.
    const progress = easeOutAt(16 / 200);
    const shown = { translate: `${320 * (1 - progress)}px 0px`, scale: "1" };
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (target: Element) => (target === layer ? shown : { translate: "none", scale: "none" }) as CSSStyleDeclaration,
    );
    const drawnBefore = drawnAt({ left: 80, top: 40, width: 800, height: 600 }, shown.translate, shown.scale);
    setTime(1016);
    // The viewer refits the page to the wider room: bigger, further left.
    const rest = { left: 300 - room, top: 40, width: 900, height: 675 };
    placed(layer, () => rest);
    layer.style.transform = "translate(-100px, 0px) scale(1.125)";
    await Promise.resolve();
    const glides = fake.on(layer) as unknown as Clocked[];
    const aimed = glides[glides.length - 1];
    expect((aimed as unknown as { id: string }).id).toBe(PANEL_GLIDE_ID);
    // The same start time as the panel's slide: the curve goes on, never over.
    expect(aimed.startTime).toBe(1000);
    // Drawn where it was a moment ago, at the same point of the curve.
    const now = between(aimed.keyframes!, progress);
    const drawnNow = drawnAt(rest, now.translate, now.scale);
    expect(drawnNow.left).toBeCloseTo(drawnBefore.left, 3);
    expect(drawnNow.width).toBeCloseTo(drawnBefore.width, 3);
    expect(drawnNow.top).toBeCloseTo(drawnBefore.top, 3);
    // And still landing at rest.
    expect(aimed.keyframes![1]).toEqual({ translate: "0px 0px", scale: "1" });
  });

  it("lets a refit that lands nearly at the end just land", async () => {
    const { layer } = pagesAndDrawing();
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (target: Element) =>
        (target === layer ? { translate: "0.5px 0px", scale: "1" } : { translate: "none", scale: "none" }) as CSSStyleDeclaration,
    );
    setTime(1195);
    placed(layer, () => ({ left: 300 - room, top: 40, width: 900, height: 675 }));
    layer.style.transform = "translate(-100px, 0px) scale(1.125)";
    await Promise.resolve();
    expect(fake.on(layer)).toHaveLength(0);
  });

  it("re-aims a card that follows the drawing on the same clock, from where it is drawn", async () => {
    const { layer } = pagesAndDrawing();
    const anchor = placed(el({}, layer), () => ({ left: 700 - room - extra, top: 300, width: 22, height: 22 }));
    let extra = 0;
    const card = placed(el({}, document.body), () => ({ left: 740, top: 260, width: 300, height: 200 }));
    const stop = followPanelGlides(card, anchor);
    try {
      const glide = beginPanelGlide(scope)!;
      room = 320;
      glide.play();
      const progress = easeOutAt(16 / 200);
      vi.spyOn(window, "getComputedStyle").mockImplementation(
        (target: Element) =>
          (target === layer ? { translate: `${320 * (1 - progress)}px 0px`, scale: "1" } : { translate: "none", scale: "none" }) as CSSStyleDeclaration,
      );
      setTime(1016);
      extra = 60;
      placed(layer, () => ({ left: 340 - room, top: 40, width: 800, height: 600 }));
      layer.style.transform = "translate(-60px, 0px)";
      await Promise.resolve();
      const follows = fake.on(card) as unknown as Clocked[];
      const aimed = follows[follows.length - 1];
      expect((aimed as unknown as { id: string }).id).toBe(PANEL_FOLLOW_ID);
      expect(aimed.startTime).toBe(1000);
      // Drawn where it is now (its script place, 740) at this point of the curve.
      expect(Number.parseFloat(between(aimed.keyframes!, progress).translate)).toBeCloseTo(0, 3);
    } finally {
      stop();
    }
  });
});

describe("the drawing's clip under the left rail (#958)", () => {
  it("never hides the strip on the side the rail draws over, so it can't lag the rail", () => {
    const viewport = placed(el({ "data-panel-glide": "clip", "data-panel-glide-over": "left" }), () => ({
      left: 368 - room, top: 0, width: 900 + room, height: 700,
    }));
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    expect(fake.on(viewport)).toHaveLength(0);
  });

  it("still paints out past that side while the rail slides over it", () => {
    const viewport = placed(el({ "data-panel-glide": "clip", "data-panel-glide-over": "left" }), () => ({
      left: 48 + room, top: 0, width: 1220 - room, height: 700,
    }));
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    const [clip] = fake.on(viewport);
    expect(clip.keyframes).toEqual([{ clipPath: "inset(0px 0px 0px -320px)" }, { clipPath: "inset(0px 0px 0px 0px)" }]);
  });

  it("hides a gained strip as before where no rail draws over it", () => {
    const viewport = placed(el({ "data-panel-glide": "clip" }), () => ({ left: 368 - room, top: 0, width: 900 + room, height: 700 }));
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    const [clip] = fake.on(viewport);
    expect(clip.keyframes).toEqual([{ clipPath: "inset(0px 0px 0px 320px)" }, { clipPath: "inset(0px 0px 0px 0px)" }]);
  });
});

describe("easeOutAt", () => {
  it("follows the panel's ease-out curve from 0 to 1", () => {
    expect(easeOutAt(0)).toBe(0);
    expect(easeOutAt(1)).toBe(1);
    expect(easeOutAt(-1)).toBe(0);
    expect(easeOutAt(2)).toBe(1);
    // cubic-bezier(0.33, 1, 0.68, 1) is the classic ease-out cubic, 1 - (1 - x)³.
    let last = 0;
    for (let x = 0.05; x < 1; x += 0.05) {
      const y = easeOutAt(x);
      expect(y).toBeCloseTo(1 - (1 - x) ** 3, 2);
      expect(y).toBeGreaterThan(last);
      last = y;
    }
  });
});
