// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  readWalkthroughPreviewUrl,
  rememberWalkthroughPreviewUrl,
} from "./walkthrough-preview-handoff";

describe("walkthrough preview handoff", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("hands Home's cached page-1 preview URL to the viewer", () => {
    rememberWalkthroughPreviewUrl("walk-a", "/api/floor-assets/pdf-1/preview");
    expect(readWalkthroughPreviewUrl("walk-a")).toBe(
      "/api/floor-assets/pdf-1/preview",
    );
  });

  it("ignores URLs that are not the immutable preview route", () => {
    rememberWalkthroughPreviewUrl("walk-b", "https://example.com/x.jpg");
    rememberWalkthroughPreviewUrl("walk-b", "/api/floor-assets/pdf-1/file?v=1");
    rememberWalkthroughPreviewUrl("walk-b", null);
    expect(readWalkthroughPreviewUrl("walk-b")).toBeNull();
  });

  it("survives a reload through session storage", () => {
    window.sessionStorage.setItem(
      "walkthrough:preview-handoff:v1:walk-c",
      "/api/floor-assets/pdf-9/preview",
    );
    expect(readWalkthroughPreviewUrl("walk-c")).toBe(
      "/api/floor-assets/pdf-9/preview",
    );
  });
});
