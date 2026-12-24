// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { nodeForClick } from "./nodes-here";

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
