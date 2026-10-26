import { describe, expect, it } from "vitest";
import { strokeHitRegions,transformForSession } from "./stroke-transform-interaction";

describe("strokeHitRegions", () => {
  it("lets clicks inside text select the whole text box", () => {
    const points = [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.5, yPct: 0.2 }, { xPct: 0.5, yPct: 0.4 }, { xPct: 0.1, yPct: 0.4 }, { xPct: 0.1, yPct: 0.2 }];
    expect(strokeHitRegions({ points, color: "#000000", opacity: 1, widthPx: 1, text: { kind: "text", value: "Editable", fontSizePx: 16 } }, 1000, 500, 0.5)).toEqual([{ index: 0, left: 100, top: 100, width: 400, height: 100, angleDeg: 0 }]);
  });
  it("keeps the full visible width of zoomed thick ink clickable", () => {
    const regions = strokeHitRegions({ points: [{ xPct: 0.1, yPct: 0.5 }, { xPct: 0.9, yPct: 0.5 }], color: "#000000", opacity: 1, widthPx: 20 }, 1000, 500, 0.25);
    expect(regions[0]?.height).toBe(20);
  });
  it("creates disjoint targets for every centerline segment", () => {
    const regions = strokeHitRegions(
      {
        points: [
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.2, yPct: 0.1 },
        ],
        geometry: {
          type: "centerline",
          segments: [
            [
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.2, yPct: 0.1 },
            ],
            [
              { xPct: 0.8, yPct: 0.8 },
              { xPct: 0.9, yPct: 0.8 },
            ],
          ],
        },
        color: "#000",
        opacity: 1,
        widthPx: 2,
      },
      100,
      100,
      1,
    );
    expect(regions).toHaveLength(2);
    expect(regions.map((region) => region.left)).toEqual([10, 80]);
  });

  it("includes every outline and hole edge without false bridges", () => {
    const square = [
      { xPct: 0.1, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.1 },
      { xPct: 0.2, yPct: 0.2 },
      { xPct: 0.1, yPct: 0.2 },
    ];
    const regions = strokeHitRegions(
      {
        points: square,
        geometry: { type: "outline", polygons: [[square, square]] },
        color: "#000",
        opacity: 1,
        widthPx: 2,
      },
      100,
      100,
      1,
    );
    expect(regions).toHaveLength(8);
    expect(regions.map((region) => region.index)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
  });
});

it('resizes a cloud by the pointer delta without jumping to its padded hull',()=>{
 const stroke={points:[{xPct:.1,yPct:.1}],color:'#000000',opacity:1,widthPx:3,lineStyle:'cloud' as const};
 const session={annotationId:'cloud',initialStroke:stroke,start:{x:330,y:210},bbox:{left:100,top:100,width:200,height:100},mode:'resize' as const,handle:'br' as const,pointerId:1};
 expect(transformForSession(session,{x:330,y:210},false)).toMatchObject({scaleX:1,scaleY:1});
 expect(transformForSession({...session,handle:'mr',start:{x:330,y:150}},{x:350,y:150},false)).toMatchObject({scaleX:1.1,scaleY:1});
});
