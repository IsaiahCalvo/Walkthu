import { expect, it } from "vitest";
import { chooseActivePageKey } from "./use-active-page-observer";

// Walkthru #559 (Codex retest): with small pages several pages show whole.
// Grid, Double and Across give them the same top, so the counter jumped to a
// neighbour and the next layout switch followed that page instead.

const whole = (key: string, top = 0) => ({ key, ratio: 1, top });

it("keeps the current page while it is as visible as any other", () => {
  expect(chooseActivePageKey([whole("p3"), whole("p4"), whole("p5")], "p4")).toBe("p4");
});

it("treats a hair less than whole as a tie", () => {
  expect(chooseActivePageKey([whole("p4"), { key: "p5", ratio: 0.995, top: 0 }], "p5")).toBe("p5");
});

it("moves on when another page is clearly more visible", () => {
  expect(chooseActivePageKey([whole("p4"), { key: "p5", ratio: 0.6, top: 0 }], "p5")).toBe("p4");
});

it("moves on when the current page is out of view", () => {
  expect(chooseActivePageKey([whole("p6", 10), whole("p7", 20)], "p2")).toBe("p6");
});
