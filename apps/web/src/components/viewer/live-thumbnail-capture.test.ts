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
  hashString,
  pageThumbnailSignature,
  serializeStrokeLayer,
} from "./live-thumbnail-capture";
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

  it("turns saved text boxes into SVG text and drops open editors", () => {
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
  });

  it("hashes deterministically", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("abc")).toMatch(/^[0-9a-f]{8}$/);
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
