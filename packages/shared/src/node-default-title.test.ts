import { describe, expect, it } from "vitest";
import { nextDefaultNodeTitle, nextDefaultNodeTitleFromCount } from "./naming";

describe("nextDefaultNodeTitle (#635)", () => {
  it("starts at Node 1 for an empty walkthrough", () => {
    expect(nextDefaultNodeTitle([])).toBe("Node 1");
    expect(nextDefaultNodeTitleFromCount(0)).toBe("Node 1");
  });

  it("uses one past the live count when custom titles are used", () => {
    expect(nextDefaultNodeTitle([{ title: "Gate" }, { title: "Door" }])).toBe(
      "Node 3",
    );
  });

  it("picks one past the highest Node N after a middle delete", () => {
    expect(
      nextDefaultNodeTitle([{ title: "Node 1" }, { title: "Node 3" }]),
    ).toBe("Node 4");
    expect(
      nextDefaultNodeTitle([
        { title: "Node 10" },
        { title: "Node 2" },
        { title: null },
        { title: "Node 99a" },
      ]),
    ).toBe("Node 11");
  });
});
