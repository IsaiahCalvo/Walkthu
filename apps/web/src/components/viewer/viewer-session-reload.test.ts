// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  readDockChoice,
  reopenRailAfterReload,
  takeRailToReopen,
  writeDockChoice,
} from "./viewer-session";

describe("kept across a reload (Walkthu #358)", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("reopens the rail tab once", () => {
    reopenRailAfterReload("w1", "sheets");
    expect(takeRailToReopen("w2")).toBeNull();
    expect(takeRailToReopen("w1")).toBe("sheets");
    expect(takeRailToReopen("w1")).toBeNull();
  });

  it("keeps the dock's Template and Category per walk", () => {
    writeDockChoice("w1", { templateId: "t2", nodeTypeId: "c9" });
    expect(readDockChoice("w1")).toEqual({ templateId: "t2", nodeTypeId: "c9" });
    expect(readDockChoice("w2")).toBeNull();
    window.sessionStorage.setItem("walkthrough.dockChoice.v1:w3", "{bad");
    expect(readDockChoice("w3")).toBeNull();
  });
});
