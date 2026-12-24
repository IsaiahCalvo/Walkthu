import { expect, it } from "vitest";
import { parseInviteEmails } from "./project-invites";
import { inStoredOrder } from "./home-sortable";

it("takes each address once from a typed or pasted list", () => {
  expect(parseInviteEmails("A@x.com, b@x.com;a@x.com\nnot-an-address  c@x.co.uk"))
    .toEqual(["a@x.com", "b@x.com", "c@x.co.uk"]);
  expect(parseInviteEmails("nobody")).toEqual([]);
});

it("keeps a dragged order, with anything new in its own place at the top", () => {
  const rows = ["a", "b", "c", "d"].map((id) => ({ id }));
  const order = inStoredOrder(rows, ["c", "gone", "a"]).map(({ id }) => id);
  expect(order.indexOf("c")).toBeLessThan(order.indexOf("a"));
  expect([...order].sort()).toEqual(["a", "b", "c", "d"]);
  expect(inStoredOrder(rows, [])).toEqual(rows);
});
