import { describe, expect, it } from "vitest";
import { filterWalkthroughs, formatEdited, walkthroughStatusChips } from "./walkthroughList";

const w = (name: string, updated_at: string, address: string | null = null) => ({
  id: name, name, address, status: "draft", owner_id: "u", updated_at, default_floor_id: null,
});

describe("walkthrough status chips", () => {
  const mk = (name: string, status: string) => ({ ...w(name, "2026-11-01T00:00:00Z"), status });
  const list = [mk("a", "draft"), mk("b", "field-ready"), mk("c", "field-ready"), mk("d", "odd_one")];

  it("counts each status in walk order, plain words, unknown ones last", () => {
    expect(walkthroughStatusChips(list)).toEqual([
      { status: "draft", label: "Draft", count: 1 },
      { status: "field-ready", label: "Ready for the field", count: 2 },
      { status: "odd_one", label: "Odd one", count: 1 },
    ]);
  });

  it("keeps only the chosen status, with the search", () => {
    expect(filterWalkthroughs(list, "", "name", "field-ready").map((x) => x.name)).toEqual(["b", "c"]);
    expect(filterWalkthroughs(list, "c", "name", "field-ready").map((x) => x.name)).toEqual(["c"]);
  });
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
