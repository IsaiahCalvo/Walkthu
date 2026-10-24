// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { writeAnnotationSnapping } from "../survey/view-options/utils/annotationPreferences";
import { transformForSession, strokeOrientationDegrees, type TransformSession } from "../selection/stroke-transform-interaction";
import { shapeDraftStroke } from "./shape-geometry";
import { selectionBBox, transformStroke } from "../selection/stroke-selection-model";
import { textBoxPoints } from "./text-box-geometry";
import { annotationSnapTargets, snapShapePoint } from "./annotation-snapping";
const stroke: AnnotationStroke = { color: "#000000", opacity: 1, widthPx: 2, points: [{ xPct: .1, yPct: .1 }, { xPct: .2, yPct: .1 }], shape: { kind: "line" } };
const session: TransformSession = { annotationId: "a", initialStroke: stroke, start: { x: 10, y: 10 }, bbox: { left: 10, top: 10, width: 20, height: 20 }, mode: "move", pointerId: 1 };
const targets = [{ left: 50, top: 80, width: 20, height: 20 }];
describe("Survey snapping changes geometry", () => {
  beforeEach(() => writeAnnotationSnapping(true));
  it("snaps moves to other mark edges, with the same six screen pixel radius at zoom", () => {
    expect(transformForSession(session, { x: 47, y: 40 }, false, { targets, inverseScale: 1 })).toMatchObject({ dx: 40, dy: 30 });
    expect(transformForSession(session, { x: 47, y: 40 }, false, { targets, inverseScale: .25 })).toMatchObject({ dx: 37, dy: 30 });
    writeAnnotationSnapping(false);
    expect(transformForSession(session, { x: 47, y: 40 }, false, { targets, inverseScale: 1 })).toMatchObject({ dx: 37, dy: 30 });
    writeAnnotationSnapping(true);
    expect(transformForSession(session, { x: 47, y: 40 }, false, { targets, inverseScale: 1, altKey: true })).toMatchObject({ dx: 37, dy: 30 });
  });
  it("snaps resize handles while keeping the host aspect ratio", () => {
    const resize: TransformSession = { ...session, mode: "resize", handle: "br", start: { x: 30, y: 30 } };
    expect(transformForSession(resize, { x: 47, y: 47 }, false, { targets, inverseScale: 1 })).toMatchObject({ scaleX: 2, scaleY: 2 });
    writeAnnotationSnapping(false);
    expect(transformForSession(resize, { x: 47, y: 47 }, false, { targets, inverseScale: 1 })).toMatchObject({ scaleX: 1.85, scaleY: 1.85 });
  });
  it("keeps Shift rotation steps while the preference or Alt disables magnets", () => {
    const rotate: TransformSession = { ...session, mode: "rotate", start: { x: 30, y: 20 } };
    const radians = 88 * Math.PI / 180, point = { x: 20 + 10 * Math.cos(radians), y: 20 + 10 * Math.sin(radians) };
    expect(transformForSession(rotate, point, false, { targets: [], inverseScale: 1 })).toMatchObject({ angleDeg: 90 });
    writeAnnotationSnapping(false);
    expect(transformForSession(rotate, point, false, { targets: [], inverseScale: 1 })).toMatchObject({ angleDeg: 88 });
    expect(transformForSession(rotate, point, true, { targets: [], inverseScale: 1 })).toMatchObject({ angleDeg: 90 });
  });
  it("snaps drawn line ends to actual shape endpoints, and Alt/off leave them free", () => {
    const anchor = { xPct: .1, yPct: .5 }, point = { xPct: .204, yPct: .102 };
    const rows = [{ id: "b", kind: "pen", stroke }];
    expect(snapShapePoint(anchor, point, rows, 1000, 500, 1, {}).point).toEqual({ xPct: .2, yPct: .1 });
    expect(snapShapePoint(anchor, point, rows, 1000, 500, 1, { altKey: true }).point).toEqual(point);
    writeAnnotationSnapping(false);
    expect(snapShapePoint(anchor, point, rows, 1000, 500, 1, {}).point).toEqual(point);
    const shifted = snapShapePoint({ xPct: .1, yPct: .1 }, { xPct: .4, yPct: .12 }, [], 1000, 500, 1, { shiftKey: true }).point;
    expect(shifted.yPct).toBe(.1);
  });
  it("excludes ink and self from edge targets and uses a callout's text box", () => {
    const rows = [{ id: "a", kind: "pen", stroke }, { id: "b", kind: "pen", stroke }, { id: "ink", kind: "pen", stroke: { ...stroke, shape: undefined } }];
    expect(annotationSnapTargets(rows, "a", 1000, 500)).toHaveLength(1);
  });
  it("keeps Survey touch radius and soft angle assist under the same preference", () => {
    const rows = [{ id: "b", kind: "pen", stroke }];
    const farPoint = { xPct: .211, yPct: .1 };
    expect(snapShapePoint(null, farPoint, rows, 1000, 500, 1, {}).endpoint).toBeNull();
    expect(snapShapePoint(null, farPoint, rows, 1000, 500, 1, { pointerType: "touch" }).point).toEqual({ xPct: .2, yPct: .1 });
    const anchor = { xPct: .1, yPct: .1 }, point = { xPct: .4, yPct: .12 };
    expect(snapShapePoint(anchor, point, [], 1000, 500, 1, { pointerType: "pen" }).point.yPct).toBe(.1);
    expect(snapShapePoint(anchor, point, [], 1000, 500, 1, { pointerType: "pen", altKey: true }).point).toEqual(point);
    writeAnnotationSnapping(false);
    expect(snapShapePoint(anchor, point, [], 1000, 500, 1, { pointerType: "pen" }).point).toEqual(point);
  });

  it("snaps a previously rotated object's final angle rather than its drag delta", () => {
    const radians = Math.PI / 6;
    const rotatedStroke: AnnotationStroke = { ...stroke, points: [{ xPct: .3, yPct: .3 }, { xPct: .3 + .2 * Math.cos(radians), yPct: .3 + .4 * Math.sin(radians) }] };
    const rotate: TransformSession = { ...session, initialStroke: rotatedStroke, mode: "rotate", start: { x: 30, y: 20 }, pageWidth: 1000, pageHeight: 500 };
    const drag = 58 * Math.PI / 180;
    const point = { x: 20 + 10 * Math.cos(drag), y: 20 + 10 * Math.sin(drag) };
    expect(transformForSession(rotate, point, false, { targets: [], inverseScale: 1 })).toMatchObject({ angleDeg: 60 });
    writeAnnotationSnapping(false);
    expect(transformForSession(rotate, point, false, { targets: [], inverseScale: 1 }).kind).toBe("rotate");
    expect(transformForSession(rotate, point, true, { targets: [], inverseScale: 1 })).toMatchObject({ angleDeg: 60 });
    expect(transformForSession(rotate, point, false, { targets: [], inverseScale: 1, altKey: true })).toMatchObject({ angleDeg: expect.closeTo(58) });
  });

  it.each(["rect", "ellipse", "line", "arrow", "text"] as const)("magnets the final angle of an already rotated %s using its saved geometry", kind => {
    const points = textBoxPoints({x:300,y:150,width:200,height:100,angle:0},1000,500);
    const original = kind === "text" ? { ...stroke, shape:undefined, points,geometry:{type:"centerline" as const,segments:[points]},text:{kind:"text" as const,value:"Rotated",fontSizePx:16} } : shapeDraftStroke({tool:`shape-${kind}`,start:{xPct:.3,yPct:.3},end:{xPct:.5,yPct:kind === "line" || kind === "arrow" ? .3 : .5},constrain:false,pageWidth:1000,pageHeight:500,color:"#000000",widthPx:2})!;
    const rotated=transformStroke(original,{kind:"rotate",angleDeg:30,cx:400,cy:200},1000,500)!;
    const bbox=selectionBBox(rotated,1000,500)!;
    const center={x:bbox.left+bbox.width/2,y:bbox.top+bbox.height/2};
    const rotate: TransformSession={...session,initialStroke:rotated,bbox,mode:"rotate",start:{x:center.x+100,y:center.y},pageWidth:1000,pageHeight:500};
    const drag=58*Math.PI/180,point={x:center.x+100*Math.cos(drag),y:center.y+100*Math.sin(drag)};
    const result=transformForSession(rotate,point,false,{targets:[],inverseScale:1});
    const changed=transformStroke(rotated,result,1000,500)!;
    expect(strokeOrientationDegrees(changed,1000,500)).toBeCloseTo(90,2);
  });

});
