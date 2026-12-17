import { describe, expect, it } from "vitest";
import { formatEdited } from "./walkthroughList";

describe("walkthrough list", () => {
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



it("keeps a Nightly document link on its release channel", async () => {
  const { walkthroughWebLink } = await import("./walkthroughList");
  expect(walkthroughWebLink("https://walkthru.kalvoe.com", "id/2", "nightly"))
    .toBe("https://walkthru-nightly.kalvoe.com/walkthroughs/id%2F2");
});
