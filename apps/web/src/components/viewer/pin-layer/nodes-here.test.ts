// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { nodeBesideTap, nodeForClick } from "./nodes-here";

function stack(...nodes: { id: string; selected?: boolean }[]) {
  const els = nodes.map(({ id, selected }) => {
    const el = document.createElement("div");
    el.dataset.pinId = id;
    el.dataset.selected = selected ? "true" : "false";
    el.append(document.createElement("span"));
    return el;
  });
  // The browser lists a Node's own parts before the Node.
  document.elementsFromPoint = () => els.flatMap((el) => [el.firstElementChild!, el]);
}

const at = { x: 1, y: 1 };
afterEach(() => { Reflect.deleteProperty(document, "elementsFromPoint"); });

it("steps down through Nodes on one spot, then back to the top", () => {
  stack({ id: "top" }, { id: "middle" }, { id: "low" });
  expect(nodeForClick("top", at)).toBe("top");
  stack({ id: "top", selected: true }, { id: "middle" }, { id: "low" });
  expect(nodeForClick("top", at)).toBe("middle");
  stack({ id: "top" }, { id: "middle", selected: true }, { id: "low" });
  expect(nodeForClick("top", at)).toBe("low");
  stack({ id: "top" }, { id: "middle" }, { id: "low", selected: true });
  expect(nodeForClick("top", at)).toBe("top");
});

it("leaves a Node on its own alone, so a second click still closes it", () => {
  stack({ id: "only", selected: true });
  expect(nodeForClick("only", at)).toBe("only");
});

describe("nodeBesideTap", () => {
  function page(...centres: [string, number, number][]) {
    const root = document.createElement("div");
    for (const [id, x, y] of centres) {
      const node = document.createElement("div");
      node.dataset.pinId = id;
      node.getBoundingClientRect = () => ({ x: x - 7, y: y - 7, width: 14, height: 14 }) as DOMRect;
      root.append(node);
    }
    return root;
  }

  it("takes a finger up to 12px past the dot, and no further", () => {
    const root = page(["a", 100, 100]);
    expect(nodeBesideTap(root, { x: 118, y: 100 }, "touch")?.dataset.pinId).toBe("a");
    expect(nodeBesideTap(root, { x: 120, y: 100 }, "touch")).toBeNull();
  });

  it("takes the nearest of two", () => {
    const root = page(["a", 100, 100], ["b", 124, 100]);
    expect(nodeBesideTap(root, { x: 114, y: 100 }, "touch")?.dataset.pinId).toBe("b");
  });

  it("leaves a mouse with the dot alone", () => {
    expect(nodeBesideTap(page(["a", 100, 100]), { x: 110, y: 100 }, "mouse")).toBeNull();
  });
});
