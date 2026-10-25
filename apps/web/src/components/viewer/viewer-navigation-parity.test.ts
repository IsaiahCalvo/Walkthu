import { describe, it, expect } from "vitest";
import { createPanVelocityTracker, createPanMomentumRunner } from "./panMomentum";
import { createZoomGlide, retargetZoomGlide, stepZoomGlide } from "./zoomGlide";
import { getWheelZoomScale, getDocumentMinimumScale } from "./pdfZoomMath";
import {fromSurveyZoom,toSurveyZoom} from "./viewer-zoom-units";
import { fitPageTransform } from "./viewer-fit";
import { createWheelOverscroll, rubberScale } from "./elasticEdges";
import { unresistedZoom } from "./zoom-resistance";

it("shows the same PDF point scale as Survey while retaining saved canvas coordinates",()=>{
  expect(816*fromSurveyZoom(1)).toBe(612);
  expect(toSurveyZoom(0.75)).toBe(1);
});
it("fits the page below the formatting overlay with Survey's scaled page gaps",()=>{
  const fit=fitPageTransform("fit-page",{key:"p",left:0,top:0,width:816,height:1056},1200,800,{left:0,right:0,top:36});
  expect(fit.scale).toBeCloseTo(764/(1056+128/3));
  expect(fit.ty).toBeCloseTo(36+(64/3)*fit.scale);
});

describe("Survey navigation parity", () => {
  it("fits the page into the usable band beside an open rail", () => {
    const page={key:"p1",left:0,top:0,width:1000,height:600};
    const fit=fitPageTransform("fit-page",page,1200,800,{left:260,right:0});
    expect(fit.scale).toBeCloseTo(0.9);
    expect(fit.tx).toBeCloseTo(280);
    expect(fit.ty).toBeCloseTo((64/3)*fit.scale);
  });

  it("resists zoom limits continuously when catching an existing spring return", () => {
    const shown = rubberScale(80, 0.5, 40);
    expect(shown).toBeGreaterThan(40);
    expect(shown).toBeLessThan(72);
    expect(rubberScale(unresistedZoom(shown, 0.5, 40), 0.5, 40)).toBeCloseTo(shown);
  });
  it("gives a wheel notch a bounded edge bounce with a guaranteed way home", () => {
    const edge = createWheelOverscroll();
    edge.wheel("y", { delta: 100, room: 0, dimension: 800, notch: true, cancelable: true, now: 0 });
    edge.frame(0);
    expect(edge.frame(100).y).toBeGreaterThan(0);
    expect(edge.frame(2000)).toEqual({ x: 0, y: 0, active: false });
  });
  it("coasts after a quick release and stays still after a hold", () => {
    const tracker = createPanVelocityTracker();
    tracker.start(0, 0, 0);
    tracker.move(100, 0, 50);
    expect(tracker.release(70).vx).toBeGreaterThan(2);
    tracker.start(0, 0, 100);
    tracker.move(100, 0, 150);
    expect(tracker.release(300)).toEqual({ vx: 0, vy: 0 });
  });
  it("stops a coast at a bound and yields to page navigation", () => {
    let frame: FrameRequestCallback = () => {};
    let position = 100;
    const runner = createPanMomentumRunner({
      getScroll: () => ({ left: position, top: 0 }),
      scrollBy: dx => { position = Math.max(0, position + dx); },
      requestFrame: callback => { frame = callback; return 1; },
      cancelFrame: () => {}, now: () => 0,
    });
    runner.start(2, 0);
    frame(100);
    expect(position).toBe(0);
    frame(116);
    expect(runner.isRunning()).toBe(false);
    position = 1000;
    runner.start(1, 0);
    frame(16);
    position = 500;
    frame(32);
    expect(position).toBe(500);
    expect(runner.isRunning()).toBe(false);
  });
  it("retargets a zoom glide continuously and lands exactly on its target", () => {
    const first = stepZoomGlide(createZoomGlide({ from: 1, to: 1.2 }), 60);
    expect(first.shown).toBeGreaterThan(1);
    expect(first.shown).toBeLessThan(1.2);
    const next = retargetZoomGlide(first, { to: 1.44, now: 60 });
    expect(next.from).toBe(first.shown);
    expect(stepZoomGlide(next, 280).shown).toBe(1.44);
  });
  it("normalizes line-mode notches and keeps trackpad pinch rate", () => {
    expect(getWheelZoomScale(1, { deltaY: -1, deltaMode: 1 })).toBeCloseTo(Math.exp(16 * 0.00145));
    expect(getWheelZoomScale(1, { deltaY: -4 })).toBeCloseTo(Math.exp(4 * 0.0125));
  });
  it("fits the requested mixed-size page and computes whole-document extents", () => {
    const page = { key: "second", left: 100, top: 1200, width: 1200, height: 600 };
    const fit = fitPageTransform("fit-page", page, 1000, 800);
    expect(fit.scale).toBe(0.8);
    expect(page.left * fit.scale + fit.tx).toBe(20);
    expect(page.top * fit.scale + fit.ty).toBeCloseTo((64/3)*fit.scale);
    expect(fitPageTransform("fit-height", page, 1000, 800).scale).toBeCloseTo(800 / (600+128/3));
    expect(getDocumentMinimumScale({ viewportWidth: 1000, viewportHeight: 800, pageWidths: [600, 1200], pageHeights: [1200, 600], pageGap: 16 })).toBeCloseTo(800 / 1848);
  });
});

it("Fit Width keeps the visible vertical middle even when its scale does not change",()=>{
 const current={tx:20,ty:-400,scale:.8};
 const result=fitPageTransform("fit-width",{key:"p",left:0,top:0,width:1200,height:1800},1000,800,{left:0,right:0,top:36},current);
 expect(result.scale).toBe(.8);expect(result.ty).toBeCloseTo(-400);
});
