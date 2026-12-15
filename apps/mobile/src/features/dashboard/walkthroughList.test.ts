import { describe, expect, it } from "vitest";
import { filterWalkthroughs, formatEdited } from "./walkthroughList";

const w = (name: string, updated_at: string, address: string | null = null) => ({
  id: name, name, address, status: "draft", owner_id: "u", updated_at, default_floor_id: null,
});

describe("walkthrough list", () => {
  const list = [w("Level 2", "2026-11-01T00:00:00Z", "Collier NYC"), w("Level 10", "2026-11-15T00:00:00Z"), w("annex", "2026-10-01T00:00:00Z")];

  it("puts the last edited first", () => {
    expect(filterWalkthroughs(list, "", "edited").map((x) => x.name)).toEqual(["Level 10", "Level 2", "annex"]);
  });

  it("sorts names the way people read them", () => {
    expect(filterWalkthroughs(list, "", "name").map((x) => x.name)).toEqual(["annex", "Level 2", "Level 10"]);
  });

  it("searches name and address", () => {
    expect(filterWalkthroughs(list, "collier", "edited").map((x) => x.name)).toEqual(["Level 2"]);
  });

  it("writes a short date", () => {
    expect(formatEdited("2026-11-16T12:00:00Z")).toBe("Nov 16, 2026");
    expect(formatEdited("nope")).toBe("");
  });
});

describe("walkthroughWebLink", () => {
  it("points at the walkthrough's web page, whatever the app address ends with", async () => {
    const { walkthroughWebLink } = await import("./walkthroughList");
    expect(walkthroughWebLink("https://walkthru.kalvoe.com", "b9064d8f")).toBe("https://walkthru.kalvoe.com/walkthroughs/b9064d8f");
    expect(walkthroughWebLink("https://walkthru.kalvoe.com//", "b9064d8f")).toBe("https://walkthru.kalvoe.com/walkthroughs/b9064d8f");
  });
});

describe("walkthroughStatusLabel", () => {
  it("shows each status in plain words", async () => {
    const { walkthroughStatusLabel } = await import("./walkthroughList");
    expect(walkthroughStatusLabel("draft")).toBe("Draft");
    expect(walkthroughStatusLabel("field-ready")).toBe("Ready for the field");
    expect(walkthroughStatusLabel("review")).toBe("In review");
    expect(walkthroughStatusLabel("on_hold")).toBe("On hold");
  });
});

it("supports reverse natural order and compares edits by instant across time zones", () => {
  const list = [w("A2", "2026-11-01T09:00:00-05:00"), w("A10", "2026-11-01T13:00:00Z"), w("A1", "invalid")];
  expect(filterWalkthroughs(list, "", "reverseName").map((item) => item.name)).toEqual(["A10", "A2", "A1"]);
  expect(filterWalkthroughs(list, "", "edited").map((item) => item.name)).toEqual(["A2", "A10", "A1"]);
  expect(filterWalkthroughs(list, "", "oldest").map((item) => item.name)).toEqual(["A10", "A2", "A1"]);
});

it("keeps a Nightly document link on its release channel", async () => {
  const { walkthroughWebLink } = await import("./walkthroughList");
  expect(walkthroughWebLink("https://walkthru.kalvoe.com", "id/2", "nightly"))
    .toBe("https://walkthru-nightly.kalvoe.com/walkthroughs/id%2F2");
});
