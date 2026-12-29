// @vitest-environment jsdom

import { IDBFactory } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setDeviceCacheOwnerResolverForTests } from "@/lib/device-cache/device-cache-owner";
import {
  LIVE_THUMBNAIL_CHANGED_EVENT,
  loadLiveThumbnail,
  storeLiveThumbnail,
} from "@/lib/device-cache/live-thumbnail-cache";
import type { FloorRecord } from "@/lib/walkthroughs";
import {
  collectPinMarks,
  drawPageThumbnail,
  findPageThumbnailParts,
  hashString,
  pageThumbnailSignature,
  paintLivePageMarks,
  serializeStrokeLayer,
} from "./live-thumbnail-capture";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { publishPagePdfMarks, type PagePdfMarks } from "./pdf-marks-picture";
import { homeCardPage } from "./use-live-thumbnail-capture";

function floor(id: string, level: number, assetId = `${id}-asset`): FloorRecord {
  return {
    id,
    name: id,
    level_index: level,
    active_asset_id: assetId,
    floor_assets: [
      {
        id: assetId,
        kind: "floor_plan",
        format: "pdf",
        storage_path: `w/${assetId}.pdf`,
        original_filename: "a.pdf",
        width: null,
        height: null,
      },
    ],
  };
}

function strokeSvg(inner: string) {
  const host = document.createElement("div");
  host.innerHTML = `<svg data-stroke-layer-page="f:0">${inner}</svg>`;
  document.body.appendChild(host);
  const svg = host.querySelector("svg") as SVGSVGElement;
  Object.defineProperty(svg, "clientWidth", { value: 800 });
  Object.defineProperty(svg, "clientHeight", { value: 600 });
  return svg;
}

afterEach(() => {
  document.body.innerHTML = "";
  setDeviceCacheOwnerResolverForTests(null);
});

describe("homeCardPage", () => {
  it("picks page 1 of the lowest floor, like the Home summary", () => {
    expect(homeCardPage([floor("b", 2), floor("a", 0), floor("c", 1)])).toEqual({
      pageKey: "a:0",
      assetKey: "a-asset|w/a-asset.pdf",
    });
    expect(homeCardPage([])).toBeNull();
  });
});

describe("serializeStrokeLayer", () => {
  it("keeps saved ink and drops selection chrome", () => {
    const svg = strokeSvg(
      '<path d="M0 0 L10 10" stroke="red"></path><g data-stroke-selection="x"><rect></rect></g><rect data-stroke-hit-segment="a:1"></rect>',
    );
    const out = serializeStrokeLayer(svg)!;
    expect(out).toContain('viewBox="0 0 800 600"');
    expect(out).toContain("M0 0 L10 10");
    expect(out).not.toContain("data-stroke-selection");
    expect(out).not.toContain("data-stroke-hit-segment");
  });

  it("turns saved text boxes into SVG text, line by line, and drops open editors", () => {
    // jsdom lays nothing out: letters 6 px wide, a line of 15 px after each break.
    Range.prototype.getClientRects = function (this: Range) {
      const before = this.startContainer.textContent!.slice(0, this.startOffset).split("\n");
      return [new DOMRect(before.at(-1)!.length * 6 + 4, before.length * 15 - 15, 6, 15)] as unknown as DOMRectList;
    };
    const svg = strokeSvg(
      '<foreignObject x="10" y="20" width="100" height="40"><div style="font-size: 12px; color: blue;">Door\nhere</div></foreignObject>' +
        '<foreignObject x="0" y="0" width="10" height="10"><textarea>draft</textarea></foreignObject>',
    );
    const out = serializeStrokeLayer(svg)!;
    expect(out).not.toContain("foreignObject");
    expect(out).not.toContain("draft");
    expect(out).toContain("<tspan");
    expect(out).toContain("Door");
    expect(out).toContain("here");
    expect(out.match(/<tspan x="14"/g)).toHaveLength(2);
    expect(document.querySelector("body > .viewer-editorial")).toBeNull();
  });

  it("returns an empty string when nothing is drawn", () => {
    expect(serializeStrokeLayer(strokeSvg(""))).toBe("");
  });
});

describe("pageThumbnailSignature", () => {
  const pin = {
    xPct: 0.5,
    yPct: 0.25,
    radiusPct: 0.01,
    ring: "red",
    fill: "white",
    glyph: "A",
    glyphColor: "red",
  };

  it("changes when ink or nodes change, not otherwise", () => {
    const base = pageThumbnailSignature("asset", { strokesSvg: "<svg/>", pins: [pin] });
    expect(pageThumbnailSignature("asset", { strokesSvg: "<svg/>", pins: [pin] })).toBe(base);
    expect(
      pageThumbnailSignature("asset", { strokesSvg: "<svg/>", pins: [{ ...pin, xPct: 0.6 }] }),
    ).not.toBe(base);
    expect(pageThumbnailSignature("asset", { strokesSvg: "<svg>x</svg>", pins: [pin] })).not.toBe(
      base,
    );
    expect(pageThumbnailSignature("other", { strokesSvg: "<svg/>", pins: [pin] })).not.toBe(base);
    expect(
      pageThumbnailSignature("asset", { strokesSvg: "<svg/>", pins: [pin], rotation: 90 }),
    ).not.toBe(base);
    expect(
      pageThumbnailSignature("asset", { strokesSvg: "<svg/>", pins: [pin], rotation: 270 }),
    ).not.toBe(
      pageThumbnailSignature("asset", { strokesSvg: "<svg/>", pins: [pin], rotation: 90 }),
    );
  });

  it("changes when one of the PDF's own marks is moved, recoloured or hidden", () => {
    const mark = { id: "8R", left: 10, top: 10, width: 20, height: 20, rotation: 0, hidden: false };
    const sign = (changed: object) =>
      pageThumbnailSignature("asset", {
        strokesSvg: null,
        pins: [],
        pdfMarks: { marks: { marks: [{ ...mark, ...changed } as never], appearances: new Map(), width: 100, height: 100 } },
      });
    const signs = [{}, { left: 30 }, { style: { stroke: "#0000ff" } }, { hidden: true }].map(sign);
    expect(new Set(signs).size).toBe(4);
    expect(sign({})).toBe(signs[0]);
  });

  it("knows a Node by its Category's picture, not by the signed address of the day", () => {
    const signed = (day: string) =>
      pageThumbnailSignature("asset", { strokesSvg: null, pins: [{ ...pin, picture: `https://files/cam.png?day=${day}` }] });
    expect(signed("1")).toBe(signed("2"));
    expect(signed("1")).not.toBe(pageThumbnailSignature("asset", { strokesSvg: null, pins: [pin] }));
  });

  it("hashes deterministically", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("abc")).toMatch(/^[0-9a-f]{8}$/);
  });
});

function rectAt(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function pinAt(id: string, left: number, top: number) {
  const pin = document.createElement("div");
  pin.dataset.pinId = id;
  pin.setAttribute("role", "button");
  pin.getBoundingClientRect = () => rectAt(left, top, 20, 20);
  return pin;
}

describe("collectPinMarks", () => {
  it("draws only the page's own Nodes, not another open walk's at the same spot (#1005)", () => {
    // Walk B's page, with no Nodes of its own.
    const pageB = document.createElement("div");
    pageB.dataset.pageKey = "floor-b:0";
    pageB.getBoundingClientRect = () => rectAt(0, 0, 800, 600);
    document.body.appendChild(pageB);
    // Walk A, open in a hidden tab, lays out over the same screen box.
    const pageA = document.createElement("div");
    pageA.dataset.pageKey = "floor-a:0";
    pageA.getBoundingClientRect = () => rectAt(0, 0, 800, 600);
    pageA.appendChild(pinAt("a-node-1", 100, 100));
    pageA.appendChild(pinAt("a-node-2", 300, 200));
    document.body.appendChild(pageA);

    expect(collectPinMarks(pageB)).toEqual([]);

    pageB.appendChild(pinAt("b-node-1", 390, 290));
    const marks = collectPinMarks(pageB);
    expect(marks).toHaveLength(1);
    expect(marks[0]!.xPct).toBeCloseTo(0.5);
    expect(marks[0]!.yPct).toBeCloseTo(0.5);
    expect(collectPinMarks(pageA)).toHaveLength(2);
  });
});

describe("drawPageThumbnail rotation", () => {
  it("reads data-view-rotation from the page shell and renders a rotated landscape page as portrait", async () => {
    const page = document.createElement("div");
    page.dataset.pageKey = "f1:0";
    page.dataset.viewRotation = "90";
    Object.defineProperty(page, "offsetWidth", { value: 1100 });
    Object.defineProperty(page, "offsetHeight", { value: 850 });
    const baseCanvas = document.createElement("canvas");
    baseCanvas.width = 1100;
    baseCanvas.height = 850;
    const pdfPage = document.createElement("div");
    pdfPage.className = "react-pdf__Page";
    pdfPage.appendChild(baseCanvas);
    page.appendChild(pdfPage);
    document.body.appendChild(page);

    const parts = findPageThumbnailParts("f1:0");
    expect(parts?.rotation).toBe(90);

    const calls: string[] = [];
    const mockCtx = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      font: "",
      textAlign: "",
      textBaseline: "",
      fillRect: vi.fn(),
      save: vi.fn(() => calls.push("save")),
      restore: vi.fn(() => calls.push("restore")),
      translate: vi.fn((x: number, y: number) => calls.push(`translate(${x},${y})`)),
      rotate: vi.fn((rad: number) => calls.push(`rotate(${rad.toFixed(2)})`)),
      drawImage: vi.fn((_img: unknown, _x: number, _y: number, w: number, h: number) =>
        calls.push(`drawImage(${w}x${h})`),
      ),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
    };
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(mockCtx as unknown as CanvasRenderingContext2D);
    const toDataUrlSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue("data:image/webp;base64,AAAA");

    try {
      const drawn = await drawPageThumbnail(parts!);
      expect(drawn).not.toBeNull();
      // Landscape 1100x850 rotated 90° becomes portrait (width < height).
      expect(drawn!.width).toBeLessThan(drawn!.height);
      expect(drawn!.height).toBe(720);
      expect(drawn!.width).toBe(Math.round(850 * (720 / 1100)));
      expect(drawn!.rotation).toBe(90);
      expect(calls).toContain(`translate(${drawn!.width},0)`);
      expect(calls).toContain(`rotate(${(Math.PI / 2).toFixed(2)})`);
      expect(calls).toContain(`drawImage(720x${drawn!.width})`);
    } finally {
      getContextSpy.mockRestore();
      toDataUrlSpy.mockRestore();
    }
  });
});

describe("live thumbnail cache", () => {
  it("stores per walkthrough and announces the change", async () => {
    setDeviceCacheOwnerResolverForTests(async () => "user-a");
    const env = { indexedDb: new IDBFactory() };
    const heard = vi.fn();
    window.addEventListener(LIVE_THUMBNAIL_CHANGED_EVENT, (event) =>
      heard((event as CustomEvent).detail.walkthroughId),
    );
    const thumb = {
      src: "data:image/webp;base64,AAAA",
      width: 720,
      height: 480,
      signature: "abcd1234",
      capturedAt: 1,
    };
    expect(await storeLiveThumbnail("w1", thumb, env)).toBe(true);
    expect(await loadLiveThumbnail("w1", env)).toEqual(thumb);
    expect(await loadLiveThumbnail("w2", env)).toBeNull();
    expect(heard).toHaveBeenCalledWith("w1");
  });
});

describe("findPageThumbnailParts under Survey's page engine (KAL-953)", () => {
  function enginePage(key: string, turned: boolean) {
    const pageDiv = document.createElement("div");
    pageDiv.className = "survey-pdfjs-page-div";
    const canvas = document.createElement("canvas");
    canvas.className = "survey-pdfjs-page-canvas";
    canvas.width = 800;
    canvas.height = 600;
    const box = document.createElement("div");
    box.dataset.pageKey = key;
    box.setAttribute("data-survey-engine-page", "");
    if (turned) box.dataset.viewRotation = "90";
    Object.defineProperty(box, "offsetWidth", { value: 1066 });
    Object.defineProperty(box, "offsetHeight", { value: 800 });
    pageDiv.append(canvas, box);
    document.body.appendChild(pageDiv);
    return { pageDiv, canvas };
  }

  it("draws from the engine's page canvas for an upright page", () => {
    const { pageDiv, canvas } = enginePage("eng:0", false);
    expect(findPageThumbnailParts("eng:0")?.base).toBe(canvas);
    pageDiv.remove();
  });

  it("takes the highlights, which the page keeps in a box of their own", () => {
    const { pageDiv } = enginePage("eng:2", false);
    const tint = document.createElement("div");
    tint.dataset.pageTint = "eng:2";
    tint.appendChild(strokeSvg('<path d="M0 5 L90 5" stroke="#ffeb3b"></path>'));
    pageDiv.appendChild(tint);
    const parts = findPageThumbnailParts("eng:2")!;
    expect(parts.tintsSvg).toContain("M0 5 L90 5");
    expect(pageThumbnailSignature("asset", parts)).not.toBe(
      pageThumbnailSignature("asset", { ...parts, tintsSvg: null }),
    );
    pageDiv.remove();
  });

  it("leaves a form's fields to the copied picture, which has the answers (KAL-1018)", async () => {
    const { pageDiv } = enginePage("eng:3", false);
    const mark = (id: string, subtype: string) => {
      const canvas = document.createElement("canvas");
      return { canvas, mark: { id, subtype, left: 0, top: 0, width: 10, height: 10, rotation: 0, style: {} } as unknown as PdfImportedAnnotation };
    };
    const drawn = [mark("9R", "Widget"), mark("7R", "Text")];
    const back = publishPagePdfMarks("eng:3", "fixed", {
      marks: drawn.map((one) => one.mark),
      appearances: new Map(drawn.map((one) => [one.mark.id, { canvas: one.canvas }])) as unknown as PagePdfMarks["appearances"],
      width: 1066,
      height: 800,
    });
    const drawImage = vi.fn();
    const ctx = new Proxy({ canvas: { width: 1066, height: 800 }, drawImage } as Record<string, unknown>, {
      get: (target, key: string) => (key in target ? target[key] : () => undefined),
    });
    await paintLivePageMarks(ctx as unknown as CanvasRenderingContext2D, "eng:3");
    expect(drawImage.mock.calls.map(([picture]) => picture)).toEqual([drawn[1]!.canvas]);
    back();
    pageDiv.remove();
  });

  it("skips the engine's canvas for a turned page (it is drawn turned)", () => {
    const { pageDiv } = enginePage("eng:1", true);
    expect(findPageThumbnailParts("eng:1")?.base).toBeNull();
    pageDiv.remove();
  });
});
