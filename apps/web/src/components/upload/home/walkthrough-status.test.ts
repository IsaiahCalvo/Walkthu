import { describe, expect, it } from "vitest";
import {
  filterHomeWalkthroughs,
  walkthroughStatusDot,
  walkthroughStatusLabel,
} from "./walkthrough-status";

describe("walkthrough status words", () => {
  it("names each stored status in plain words", () => {
    expect(walkthroughStatusLabel("draft")).toBe("Draft");
    expect(walkthroughStatusLabel("field-ready")).toBe("Ready");
    expect(walkthroughStatusLabel("review")).toBe("In review");
    expect(walkthroughStatusLabel("")).toBe("Draft");
  });

  it("searches name and address, whatever the status", () => {
    const list = [
      { name: "Pass28 Wing A", address: null, status: "draft" },
      { name: "North Annex", address: "Pass28 Ave", status: "field-ready" },
      { name: "Other", address: null, status: "draft" },
    ];
    expect(filterHomeWalkthroughs(list, "").map((w) => w.name)).toEqual(["Pass28 Wing A", "North Annex", "Other"]);
    expect(filterHomeWalkthroughs(list, " pass28 ").map((w) => w.name)).toEqual(["Pass28 Wing A", "North Annex"]);
  });

  it("finds Café by cafe, and cafe by café, in the name, address and labels (#1057)", () => {
    const cafes = [
      { id: "a", name: "Café walk", address: null },
      { id: "b", name: "cafe walk", address: null },
      { id: "c", name: "Address only", address: "12 Café Street" },
      { id: "d", name: "Label only", address: null },
      { id: "e", name: "Other", address: null },
    ];
    const labels = (id: string) => (id === "d" ? ["Café jobs"] : []);
    for (const query of ["cafe", "café", "CAFÉ"]) {
      expect(filterHomeWalkthroughs(cafes, query, labels).map((w) => w.id)).toEqual(["a", "b", "c", "d"]);
    }
  });

  it("keeps green for a ready walkthrough and the accent for a draft", () => {
    expect(walkthroughStatusDot("field-ready")).toBe("var(--ok)");
    expect(walkthroughStatusDot("draft")).toBe("var(--accent)");
  });
});
