// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { getCounterTool, nextPin, openCounterDocument, setCounterTool, setShownNumbers, withShownNumbers } from "./counter-store";

const saved = (id: string, seriesId: string, displayNumber: number, seriesStart = 1) => ({
  id,
  stroke: {
    color: "#000000",
    shape: { fillColor: "#0000ff", fillOpacity: 0.5 },
    counter: { seriesId, createdAt: displayNumber, seriesStart, displayNumber, pointerAngle: 225, seriesName: "Doors" },
  },
});

describe("the Counter in hand", () => {
  beforeEach(() => {
    openCounterDocument(null);
    openCounterDocument("walk");
  });

  it("starts a count with the first pin, and the next pins join it", () => {
    const first = nextPin([]);
    expect(first.counter).toMatchObject({ seriesStart: 1, displayNumber: 1, pointerAngle: 225 });
    const second = nextPin([{ stroke: { color: first.numberColor, counter: first.counter } }]);
    expect(second.counter).toMatchObject({ seriesId: first.counter.seriesId, displayNumber: 2 });
  });

  it("takes the count's own name, start and colours, not the tool's", () => {
    setCounterTool({ seriesId: "a", pinColor: "#ff0000" });
    expect(nextPin([saved("1", "a", 10, 10), saved("2", "b", 1)])).toMatchObject({
      counter: { displayNumber: 11, seriesStart: 10, seriesName: "Doors" },
      pinColor: "#0000ff",
      pinOpacity: 0.5,
      numberColor: "#000000",
    });
  });

  it("gives a duplicated count its name and start with its first pin", () => {
    setCounterTool({ seriesId: "copy", copied: { seriesId: "copy", seriesName: "Doors copy", seriesStart: 10 } });
    const first = nextPin([saved("1", "a", 1)]);
    expect(first.counter).toMatchObject({ seriesId: "copy", seriesName: "Doors copy", seriesStart: 10, displayNumber: 10 });
    setCounterTool({ seriesId: "another" });
    expect(nextPin([]).counter.seriesName).toBeUndefined();
  });

  it("lets go of the count in another document", () => {
    setCounterTool({ seriesId: "a" });
    openCounterDocument("another walk");
    expect(getCounterTool().seriesId).toBeNull();
  });

  it("gives an export the numbers the page shows", () => {
    setShownNumbers([saved("1", "a", 2)]);
    const [one, other] = withShownNumbers([saved("1", "a", 7), saved("2", "a", 8)]);
    expect(one!.stroke.counter.displayNumber).toBe(2);
    expect(other!.stroke.counter.displayNumber).toBe(8);
  });
});
