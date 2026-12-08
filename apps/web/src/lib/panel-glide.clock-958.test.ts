// @vitest-environment jsdom
// Walkthru #958, tester on 963: closing Pages, the panel's edge left on time
// but the drawing held its old place for a frame or two, so a band of empty
// ground opened between them. The drawing's glide waited for the compositor
// to start it, and the viewer's refit started it anew, waiting again. The
// panel's own slide is a CSS transition that the browser starts a frame
// later. Now every glide and the panel's slide run on one clock: this
// frame's time at once, then the first painted frame's.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { PANEL_GLIDE_ID, beginPanelGlide } from "./panel-glide";

type Box = { left: number; top: number; width: number; height: number };
type Clocked = { id?: string; startTime?: number | null; playState?: string };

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

  it("moves both onto the first painted frame's time, together", () => {
    const { slide, layer } = pagesAndDrawing();
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    runFrame(1016);
    const [drawing] = fake.on(layer) as unknown as Clocked[];
    expect(drawing.startTime).toBe(1016);
    expect(slide.startTime).toBe(1016);
  });

  it("starts a glide the refit begins anew on that frame's time, never waiting", async () => {
    const { layer } = pagesAndDrawing();
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    runFrame(1016);
    // The viewer refits the page later in that frame: the glide starts anew.
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (target: Element) =>
        (target === layer ? { translate: "320px 0px", scale: "1" } : { translate: "none", scale: "none" }) as CSSStyleDeclaration,
    );
    setTime(1016);
    placed(layer, () => ({ left: 300 - room, top: 40, width: 900, height: 675 }));
    layer.style.transform = "translate(-100px, 0px) scale(1.125)";
    await Promise.resolve();
    const glides = fake.on(layer) as unknown as Clocked[];
    const anew = glides[glides.length - 1];
    expect((anew as unknown as { id: string }).id).toBe(PANEL_GLIDE_ID);
    expect(anew.startTime).toBe(1016);
  });

  it("leaves a slide that already finished or a later change moved alone", () => {
    const { slide } = pagesAndDrawing();
    const glide = beginPanelGlide(scope)!;
    room = 320;
    glide.play();
    // Another change put the slide on its own clock before the frame came.
    slide.startTime = 1008;
    runFrame(1016);
    expect(slide.startTime).toBe(1008);
  });
});
