import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

import {
  DARK_PAGES_CSS, DARK_PAGES_FILTER, DARK_PAGES_IOS, DARK_PAGES_KEY, DARK_PAGE_FILL, THIN_LINES_HINT, THIN_LINES_KEY,
  THIN_LINE_LEVELS, applyMatrix, chainMatrices, darkPagesMatrix, hueRotateMatrix, invertMatrix, iosDarkPages,
  loadPageLook, normalizeThinLines, photoPlanKnown, saveDarkPages, saveThinLines, type PageLookStorage,
} from "./pageLook";

const close = (actual: readonly number[], expected: readonly number[], digits = 4) =>
  expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, digits));

describe("Dark pages: Survey's colour transform", () => {
  it("is Survey's filter word for word, and the same two steps for React Native", () => {
    // Survey src/styles/darkPages.css; Walkthru web globals.css.
    expect(DARK_PAGES_CSS).toBe("invert(0.9) hue-rotate(180deg)");
    expect(DARK_PAGES_FILTER).toEqual([{ invert: 0.9 }, { hueRotate: "180deg" }]);
  });

  it("makes one colour matrix: -0.8 x the hue turn, plus 0.9", () => {
    close(darkPagesMatrix(), [
      0.4592, -1.144, -0.1152, 0, 0.9,
      -0.3408, -0.344, -0.1152, 0, 0.9,
      -0.3408, -1.144, 0.6848, 0, 0.9,
      0, 0, 0, 1, 0,
    ]);
  });

  it("is the W3C invert and hue-rotate matrices", () => {
    close(invertMatrix(0.9), [-0.8, 0, 0, 0, 0.9, 0, -0.8, 0, 0, 0.9, 0, 0, -0.8, 0, 0.9, 0, 0, 0, 1, 0]);
    close(hueRotateMatrix(0), [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0], 3);
    // Android chains the two the other way (ColorMatrix.preConcat): the same matrix.
    close(chainMatrices(hueRotateMatrix(180), invertMatrix(0.9)), darkPagesMatrix());
  });

  it("turns white paper to the near-black the page box takes, and black ink to soft white", () => {
    close(applyMatrix(darkPagesMatrix(), [1, 1, 1]), [0.1, 0.1, 0.1]);
    close(applyMatrix(darkPagesMatrix(), [0, 0, 0]), [0.9, 0.9, 0.9]);
    expect(Math.round(0.1 * 255)).toBe(parseInt(DARK_PAGE_FILL.slice(1, 3), 16));
  });

  it("keeps a red cloud red-ish", () => {
    const [r, g, b] = applyMatrix(darkPagesMatrix(), [1, 0, 0]);
    expect(r).toBe(1);
    expect(g).toBeCloseTo(0.5592, 3);
    expect(b).toBeCloseTo(0.5592, 3);
  });

  it("iOS's blended layers match it exactly on greys and closely on colours", () => {
    expect(DARK_PAGES_IOS.filter).toEqual([{ hueRotate: "180deg" }]);
    expect(DARK_PAGES_IOS.layers.map(layer => layer.blend)).toEqual(["multiply", "difference"]);
    for (const grey of [0, 0.2, 0.5, 0.75, 1]) {
      const want = applyMatrix(darkPagesMatrix(), [grey, grey, grey]);
      close(iosDarkPages([grey, grey, grey]), want, 2);
    }
    for (const colour of [[1, 0, 0], [0, 0.5, 1], [0.9, 0.7, 0.1]] as const) {
      const want = applyMatrix(darkPagesMatrix(), colour);
      iosDarkPages(colour).forEach((value, index) => expect(Math.abs(value - want[index])).toBeLessThan(0.11));
    }
  });
});

describe("Thin PDF lines: Survey's levels", () => {
  it("has Off, Thin, Medium and Thick with Survey's erode sizes", () => {
    expect(THIN_LINE_LEVELS.map(level => [level.id, level.label, level.from, level.to, level.mix])).toEqual([
      ["off", "Off", undefined, undefined, undefined],
      ["thin", "Thin", 0, 1, 0.5],
      ["medium", "Medium", 1, 1, 1],
      ["thick", "Thick", 1, 2, 0.5],
    ]);
    expect(THIN_LINES_HINT).toBe("Makes faint lines easier to see. Only on your screen.");
  });

  it("reads anything else as Off", () => {
    expect(normalizeThinLines("medium")).toBe("medium");
    for (const value of [null, undefined, "", "bold", 2, "Thin"]) expect(normalizeThinLines(value)).toBe("off");
  });
});

describe("saved on this phone, under the web's keys", () => {
  const memory = () => {
    const values = new Map<string, string>();
    const storage: PageLookStorage = {
      getItem: async key => values.get(key) ?? null,
      setItem: async (key, value) => { values.set(key, value); },
    };
    return { values, storage };
  };

  it("starts light with no boost", async () => {
    expect(await loadPageLook(memory().storage)).toEqual({ darkPages: false, thinLines: "off" });
  });

  it("round trips both, as the web writes them", async () => {
    const { values, storage } = memory();
    await saveDarkPages(true, storage);
    await saveThinLines("thick", storage);
    expect(Object.fromEntries(values)).toEqual({ "walkthrough.darkPages": "1", "walkthrough.thinLines": "thick" });
    expect([DARK_PAGES_KEY, THIN_LINES_KEY]).toEqual(["walkthrough.darkPages", "walkthrough.thinLines"]);
    expect(await loadPageLook(storage)).toEqual({ darkPages: true, thinLines: "thick" });
    await saveDarkPages(false, storage);
    expect(values.get(DARK_PAGES_KEY)).toBe("0");
    expect((await loadPageLook(storage)).darkPages).toBe(false);
  });

  it("survives storage that fails or holds junk", async () => {
    const broken: PageLookStorage = {
      getItem: async () => { throw new Error("locked"); },
      setItem: async () => { throw new Error("full"); },
    };
    await expect(saveDarkPages(true, broken)).resolves.toBeUndefined();
    await expect(saveThinLines("thin", broken)).resolves.toBeUndefined();
    expect(await loadPageLook(broken)).toEqual({ darkPages: false, thinLines: "off" });
    const { values, storage } = memory();
    values.set(DARK_PAGES_KEY, "true");
    values.set(THIN_LINES_KEY, "huge");
    expect(await loadPageLook(storage)).toEqual({ darkPages: false, thinLines: "off" });
  });
});

// Review (KAL-951): the picture-plan answer was kept across floors, a failed
// lookup kept the old answer, and an unknown plan was drawn as a PDF.
describe("which plan the page looks draw on", () => {
  it("knows only this floor's own answer, and nothing while it is on the way or failed", () => {
    expect(photoPlanKnown(null, "a")).toBeNull();
    expect(photoPlanKnown({ floorId: "a", photo: false }, "a")).toBe(false);
    expect(photoPlanKnown({ floorId: "a", photo: true }, "a")).toBe(true);
    expect(photoPlanKnown({ floorId: "a", photo: false }, "b")).toBeNull();
    expect(photoPlanKnown({ floorId: "a", photo: null }, "a")).toBeNull();
    expect(photoPlanKnown({ floorId: "a", photo: false }, null)).toBeNull();
  });
});
