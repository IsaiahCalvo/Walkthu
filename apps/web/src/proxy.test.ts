import { describe, expect, it } from "vitest";
import { shouldBypassSessionRefresh } from "./proxy";

describe("proxy static asset bypass", () => {
  it("does not run session refresh for the PDF worker or public assets", () => {
    expect(shouldBypassSessionRefresh("/pdf.worker.min.mjs")).toBe(true);
    expect(shouldBypassSessionRefresh("/embedpdf/engine.wasm")).toBe(true);
    expect(shouldBypassSessionRefresh("/brand/logo.svg")).toBe(true);
  });

  it("skips session refresh for read-only public pages", () => {
    expect(shouldBypassSessionRefresh("/auth", "GET")).toBe(true);
    expect(shouldBypassSessionRefresh("/auth", "HEAD")).toBe(true);
    expect(shouldBypassSessionRefresh("/invites/invite-1", "GET")).toBe(true);
    expect(shouldBypassSessionRefresh("/shared/share-1", "GET")).toBe(true);
  });

  it("keeps public-page mutations behind session refresh", () => {
    expect(shouldBypassSessionRefresh("/auth", "POST")).toBe(false);
    expect(shouldBypassSessionRefresh("/invites/invite-1", "POST")).toBe(
      false,
    );
  });

  it("keeps authenticated app and API routes behind session refresh", () => {
    expect(shouldBypassSessionRefresh("/")).toBe(false);
    expect(shouldBypassSessionRefresh("/walkthroughs/walk-1")).toBe(false);
    expect(shouldBypassSessionRefresh("/api/floor-assets/asset-1/file")).toBe(
      false,
    );
  });
});
