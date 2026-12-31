// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import {
  readDockChoice,
  reloadViewerFitted,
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

  it("loads a walk that was left again only once it is back on screen (KAL-1054)", () => {
    const reload = vi.fn();
    const at = (pathname: string) => vi.stubGlobal("location", { pathname, reload });
    at("/walkthroughs/w1");
    reloadViewerFitted("w1");
    expect(reload).toHaveBeenCalledTimes(1);
    at("/");
    reloadViewerFitted("w1");
    const show = (walkthroughId: string) =>
      dispatchWalkthroughEvent("walkthrough.tab.activated", { kind: "walkthrough", walkthroughId, cached: true, path: "" });
    show("w2");
    expect(reload).toHaveBeenCalledTimes(1);
    show("w1");
    expect(reload).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
