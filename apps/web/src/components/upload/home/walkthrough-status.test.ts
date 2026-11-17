import { describe, expect, it } from "vitest";
import {
  HOME_STATUS_FILTERS,
  homeFilterLabel,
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

  it("never offers a Synced filter, which no walkthrough can match", () => {
    expect(HOME_STATUS_FILTERS.map(homeFilterLabel)).toEqual(["All", "Draft", "Ready"]);
  });

  it("keeps green for a ready walkthrough and the accent for a draft", () => {
    expect(walkthroughStatusDot("field-ready")).toBe("var(--ok)");
    expect(walkthroughStatusDot("draft")).toBe("var(--accent)");
  });
});
