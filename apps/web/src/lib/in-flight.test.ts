// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createInFlight } from "./in-flight";

const show = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
};

afterEach(() => show("visible"));

function shelf(wait = false) {
  const rows = new Set<string>();
  const step = () => (wait ? Promise.resolve() : undefined);
  const keep = createInFlight<string>({
    keep: (items) => (wait ? step()!.then(() => items.forEach((item) => rows.add(item))) : items.forEach((item) => rows.add(item))),
    drop: (items) => (wait ? step()!.then(() => items.forEach((item) => rows.delete(item))) : items.forEach((item) => rows.delete(item))),
  });
  return { rows, keep };
}

describe("work on its way while the page is put away", () => {
  it("is kept only while the page is hidden and the answer is out", () => {
    const { rows, keep } = shelf();
    const settle = keep.track("a", "one");
    expect([...rows]).toEqual([]);
    show("hidden");
    expect([...rows]).toEqual(["one"]);
    show("visible");
    expect([...rows]).toEqual([]);
    show("hidden");
    settle("done");
    expect([...rows]).toEqual([]);
    expect(keep.has("a")).toBe(false);
  });

  it("keeps what is sent as the page goes, and the rest when one of two is answered", () => {
    const { rows, keep } = shelf();
    show("hidden");
    const first = keep.track("a", "one");
    keep.track("a", "two");
    expect([...rows]).toEqual(["one", "two"]);
    first("done");
    expect([...rows]).toEqual(["two"]);
  });

  it("leaves a row the outbox took over", () => {
    const { rows, keep } = shelf();
    const settle = keep.track("a", "one");
    show("hidden");
    settle("kept");
    show("visible");
    expect([...rows]).toEqual(["one"]);
  });

  it("takes a file off again even when its answer comes while it is being written", async () => {
    const { rows, keep } = shelf(true);
    const settle = keep.track("a", "photo");
    show("hidden");
    settle("done");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect([...rows]).toEqual([]);
  });
});
