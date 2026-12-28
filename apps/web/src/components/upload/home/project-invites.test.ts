import { expect, it } from "vitest";
import { inStoredOrder } from "./home-sortable";

it("keeps a dragged order, with anything new in its own place at the top", () => {
  const rows = ["a", "b", "c", "d"].map((id) => ({ id }));
  const order = inStoredOrder(rows, ["c", "gone", "a"]).map(({ id }) => id);
  expect(order.indexOf("c")).toBeLessThan(order.indexOf("a"));
  expect([...order].sort()).toEqual(["a", "b", "c", "d"]);
  expect(inStoredOrder(rows, [])).toEqual(rows);
});
