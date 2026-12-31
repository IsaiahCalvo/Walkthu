// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { EASE_OUT, MOTION_MS } from "./motion";
import { PANEL_GLIDE_ID, beginPanelGlide, glidePanelChange, parseInset } from "./panel-glide";

type Box = { left: number; top: number; width: number; height: number };

/** jsdom lays nothing out: each node reports the box `place()` gives it now. */
function placed(node: HTMLElement, place: () => Box) {
  node.getBoundingClientRect = () => {
    const { left, top, width, height } = place();
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} } as DOMRect;
  };
  return node;
}

let fake: ReturnType<typeof installFakeAnimations>;
let scope: HTMLElement;
/** The room a side panel takes, as the CSS variable would. */
let room = 0;

beforeEach(() => {
  setReducedMotion(false);
  fake = installFakeAnimations();
  scope = document.createElement("div");
  document.body.appendChild(scope);
  room = 0;
});

afterEach(() => {
  fake.restore();
  document.body.innerHTML = "";
});

function el(attrs: Record<string, string>, parent: HTMLElement = scope) {
  const node = document.createElement("div");
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  parent.appendChild(node);
  return node;
}

describe("parseInset", () => {
  it("reads one to four px values", () => {
    expect(parseInset("inset(0px)")).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(parseInset("inset(0px -380px 0px 0px)")).toEqual({ top: 0, right: -380, bottom: 0, left: 0 });
    expect(parseInset("inset(1px 2px)")).toEqual({ top: 1, right: 2, bottom: 1, left: 2 });
    expect(parseInset("inset(1px 2px 3px round 4px)")).toEqual({ top: 1, right: 2, bottom: 3, left: 2 });
  });

  it("is null for anything else", () => {
    expect(parseInset("none")).toBeNull();
    expect(parseInset("circle(10px)")).toBeNull();
    expect(parseInset(undefined)).toBeNull();
  });
});

describe("a side panel takes room in one glide", () => {
  it("slides a thing anchored to the panel's edge from its old place, transform only", () => {
    const dock = placed(el({ "data-panel-glide": "move" }), () => ({ left: 1000 - room, top: 300, width: 40, height: 140 }));
    glidePanelChange(scope, () => {
      room = 380;
    });
    const [anim] = fake.on(dock);
    expect(anim.keyframes).toEqual([{ translate: "380px 0px" }, { translate: "0px 0px" }]);
    expect(anim.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT, id: PANEL_GLIDE_ID });
  });

  it("glides a child only by its own share of its parent's move", () => {
    const bar = placed(el({ "data-panel-glide": "move" }), () => ({ left: 48 + room, top: 0, width: 900 - room, height: 36 }));
    const tools = placed(el({ "data-panel-glide": "move" }, bar), () => ({ left: 48 + room + (900 - room - 200) / 2, top: 8, width: 200, height: 20 }));
    glidePanelChange(scope, () => {
      room = 320;
    });
    expect(fake.on(bar)[0].keyframes[0]).toEqual({ translate: "-320px 0px" });
    // The tools move 160px in all; the bar already carries them 320px.
    expect(fake.on(tools)[0].keyframes[0]).toEqual({ translate: "160px 0px" });
  });

  it("keeps the drawing's viewport painting its old strip until the panel covers it", () => {
    const viewport = placed(el({ "data-panel-glide": "clip" }), () => ({ left: 48, top: 72, width: 1184 - room, height: 700 }));
    glidePanelChange(scope, () => {
      room = 380;
    });
    expect(fake.on(viewport)[0].keyframes).toEqual([
      { clipPath: "inset(0px -380px 0px 0px)" },
      { clipPath: "inset(0px 0px 0px 0px)" },
    ]);
    glidePanelChange(scope, () => {
      room = 0;
    });
    // Closing, the strip it gains stays hidden until the panel slides off it.
    const closing = fake.on(viewport).at(-1)!;
    expect(closing.keyframes[0]).toEqual({ clipPath: "inset(0px 380px 0px 0px)" });
  });

  it("draws the drawing back where it was, refit included, with translate and scale only", () => {
    const viewport = placed(el({ "data-panel-glide": "clip" }), () => ({ left: 0, top: 0, width: 1000 - room, height: 700 }));
    const layer = el({ "data-panel-glide-layer": "" }, viewport);
    let scale = 1;
    placed(layer, () => ({ left: 100, top: 50, width: 800 * scale, height: 600 * scale }));
    const glide = beginPanelGlide(scope)!;
    room = 200;
    scale = 0.5;
    glide.play();
    const [anim] = fake.on(layer);
    // Twice as big again, about the layer's own top-left corner (its offset is 0, 0).
    expect(anim.keyframes[0]).toEqual({ translate: "-100px -50px", scale: "2" });
    expect(anim.keyframes[1]).toEqual({ translate: "0px 0px", scale: "1" });
  });

  it("opens the clip margin of a column the left rail pushed, for the glide only", () => {
    const column = el({ "data-panel-glide-host": "" });
    placed(el({ "data-panel-glide": "move" }, column), () => ({ left: 56 + room, top: 12, width: 40, height: 140 }));
    glidePanelChange(scope, () => {
      room = 320;
    });
    expect(column.style.overflowClipMargin).toBe("320px");
  });

  it("stops the column clipping where the browser has no clip margin (Safari)", () => {
    vi.stubGlobal("CSS", { supports: () => false });
    const column = el({ "data-panel-glide-host": "" });
    placed(el({ "data-panel-glide": "move" }, column), () => ({ left: 56 + room, top: 12, width: 40, height: 140 }));
    glidePanelChange(scope, () => {
      room = 320;
    });
    expect(column.style.overflow).toBe("visible");
    expect(column.style.overflowClipMargin ?? "").toBe("");
    vi.unstubAllGlobals();
  });

  it("does not glide a thing that just appeared or went away", () => {
    const pill = placed(el({ "data-panel-glide": "move" }), () =>
      room ? { left: 600, top: 700, width: 200, height: 30 } : { left: 0, top: 0, width: 0, height: 0 },
    );
    glidePanelChange(scope, () => {
      room = 380;
    });
    expect(fake.on(pill)).toEqual([]);
  });

  it("changes at once under Reduce motion", () => {
    setReducedMotion(true);
    const dock = placed(el({ "data-panel-glide": "move" }), () => ({ left: 1000 - room, top: 300, width: 40, height: 140 }));
    expect(beginPanelGlide(scope)).toBeNull();
    let changed = false;
    glidePanelChange(scope, () => {
      changed = true;
      room = 380;
    });
    expect(changed).toBe(true);
    expect(fake.on(dock)).toEqual([]);
  });
});
