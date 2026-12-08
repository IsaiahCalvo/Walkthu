// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { beginPanelGlide, PANEL_GLIDE_ID } from "@/lib/panel-glide";
import { EASE_OUT, MOTION_MS } from "@/lib/motion";

// #911: the Notes slot, the pin sidebar slot and the Properties panel take
// their new size or place at once when the right rail opens or closes, and
// the panel glide plays the move on the panel time, the same time and curve
// as the rail's own edge (use-rail-edge-glide.ts). jsdom lays nothing out, so
// each box reports where the rail's width puts it, as the real CSS does:
//  - the Notes slot: right-0, rail wide;
//  - the pin sidebar slot: its right edge on the rail's left edge;
//  - Properties: 260 wide, 16px left of the rail.

const VIEW = 1000;
let rail = 320;

function box(node: HTMLElement, place: () => { left: number; width: number }) {
  node.getBoundingClientRect = () => {
    const { left, width } = place();
    return { left, top: 0, width, height: 700, right: left + width, bottom: 700, x: left, y: 0, toJSON() {} } as DOMRect;
  };
  return node;
}

// The markers come from the real markup, not from this file: each box below
// copies the data-panel-glide value (or its absence) from the element's
// opening tag in the component source, so the fixture glides only if the real
// Notes slot, pin sidebar slot and Properties panel are marked.
function realTag(file: string, anchor: string) {
  const source = readFileSync(path.resolve(__dirname, file), "utf8");
  const at = source.indexOf(anchor);
  expect(at, `${anchor} in ${file}`).toBeGreaterThan(-1);
  const start = source.lastIndexOf("<", at);
  const end = source.indexOf(">", at);
  return source.slice(start, end + 1);
}

const REAL = {
  slot: realTag("walkthrough-viewer.tsx", "id={notesRailRootId}"),
  sidebar: realTag("walkthrough-viewer.tsx", "id={pinSidebarRootId}"),
  properties: realTag("properties-panel/properties-panel.tsx", 'data-testid="properties-panel"'),
};

function markOf(tag: string) {
  return /data-panel-glide="([a-z]+)"/.exec(tag)?.[1] ?? null;
}

function marked(node: HTMLElement, tag: string) {
  const mark = markOf(tag);
  if (mark) node.setAttribute("data-panel-glide", mark);
  return node;
}

function viewer() {
  const scope = document.createElement("div");
  scope.setAttribute("data-viewer-scope", "");
  const slot = marked(box(document.createElement("div"), () => ({ left: VIEW - rail, width: rail })), REAL.slot);
  const sidebar = marked(box(document.createElement("div"), () => ({ left: VIEW - rail, width: 0 })), REAL.sidebar);
  const properties = marked(
    box(document.createElement("aside"), () => ({ left: VIEW - rail - 16 - 260, width: 260 })),
    REAL.properties,
  );
  scope.append(slot, sidebar, properties);
  document.body.appendChild(scope);
  return { scope, slot, sidebar, properties };
}

let fake: ReturnType<typeof installFakeAnimations>;

beforeEach(() => {
  setReducedMotion(false);
  fake = installFakeAnimations();
  rail = 320;
});

afterEach(() => {
  fake.restore();
  document.body.innerHTML = "";
});

function moveRail(scope: HTMLElement, to: number) {
  const glide = beginPanelGlide(scope);
  rail = to;
  glide?.play();
}

const glides = (node: Element) => fake.on(node).filter((anim) => anim.id === PANEL_GLIDE_ID);

describe("the right rail's neighbours glide on the panel time, never width or right (#911)", () => {
  it("the real Notes slot clips, the pin sidebar slot and Properties move, and none transitions width or right", () => {
    expect(markOf(REAL.slot)).toBe("clip");
    expect(markOf(REAL.sidebar)).toBe("move");
    expect(markOf(REAL.properties)).toBe("move");
    for (const tag of Object.values(REAL)) {
      expect(tag).not.toMatch(/transition-\[[^\]]*\b(width|right)\b[^\]]*\]|transition-all/);
    }
  });

  it("closing: the Notes slot keeps painting the strip it gave up and folds its clip to its new edge", () => {
    const { scope, slot } = viewer();
    moveRail(scope, 48);
    const [clip] = glides(slot);
    expect(clip.keyframes).toEqual([
      { clipPath: "inset(0px 0px 0px -272px)" },
      { clipPath: "inset(0px 0px 0px 0px)" },
    ]);
    expect(clip.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });
  });

  it("opening: the Notes slot hides the strip it gained until the rail uncovers it", () => {
    rail = 48;
    const { scope, slot } = viewer();
    moveRail(scope, 320);
    const [clip] = glides(slot);
    expect(clip.keyframes).toEqual([
      { clipPath: "inset(0px 0px 0px 272px)" },
      { clipPath: "inset(0px 0px 0px 0px)" },
    ]);
    expect(clip.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });
  });

  it("the pin sidebar slot and Properties slide from their old places with translate", () => {
    const { scope, sidebar, properties } = viewer();
    moveRail(scope, 48);
    for (const node of [sidebar, properties]) {
      const [move] = glides(node);
      expect(move.keyframes).toEqual([{ translate: "-272px 0px" }, { translate: "0px 0px" }]);
      expect(move.options).toMatchObject({ duration: MOTION_MS.panel, easing: EASE_OUT });
    }
  });

  it("rides the rail's own edge glide: the same time and the same curve", () => {
    const edge = readFileSync(path.resolve(__dirname, "use-rail-edge-glide.ts"), "utf8");
    expect(edge).toMatch(/duration: MOTION_MS\.panel,\s*easing: EASE_OUT,\s*id: PANEL_GLIDE_ID/);
    expect(MOTION_MS.panel).toBe(200);
  });

  it("lands at once under Reduce motion", () => {
    setReducedMotion(true);
    const { scope, slot, sidebar, properties } = viewer();
    moveRail(scope, 48);
    for (const node of [slot, sidebar, properties]) expect(glides(node)).toHaveLength(0);
  });
});
