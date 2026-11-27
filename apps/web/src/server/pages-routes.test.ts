import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isServerHandledPath } from "./api-router";

// Cloudflare Pages runs functions/[[path]].ts only for paths listed in
// public/_routes.json. Everything else is served as a free static asset, which
// keeps page loads off the Workers free plan's 100,000 requests a day. These
// tests keep that list in step with the paths the server actually handles.
const routes = JSON.parse(
  readFileSync(join(__dirname, "../../public/_routes.json"), "utf8"),
) as { version: number; include: string[]; exclude: string[] };

function matchesRoute(pattern: string, pathname: string): boolean {
  if (pattern.endsWith("/*")) return pathname.startsWith(pattern.slice(0, -1));
  return pathname === pattern;
}

function invokesFunction(pathname: string): boolean {
  return (
    routes.include.some((p) => matchesRoute(p, pathname)) &&
    !routes.exclude.some((p) => matchesRoute(p, pathname))
  );
}

describe("Cloudflare Pages _routes.json", () => {
  it("stays within Cloudflare's limits", () => {
    expect(routes.version).toBe(1);
    expect(routes.include.length).toBeGreaterThan(0);
    expect(routes.include.length + routes.exclude.length).toBeLessThanOrEqual(100);
    for (const rule of [...routes.include, ...routes.exclude]) {
      expect(rule.length).toBeLessThanOrEqual(100);
    }
  });

  it.each([
    "/api/walkthroughs",
    "/api/internal/audio-cleanup",
    "/api/internal/crash-summary",
    "/auth/callback",
    "/manifest.webmanifest",
    "/storage/v1/object/sign/walkthrough-assets/a/b.png",
  ])("sends server path %s to the function", (pathname) => {
    expect(isServerHandledPath(pathname)).toBe(true);
    expect(invokesFunction(pathname)).toBe(true);
  });

  it.each([
    "/",
    "/walkthroughs/123",
    "/assets/index-abc123.js",
    "/pdf.worker.min.mjs",
    "/icon-192.png",
    "/embedpdf/pdfium.wasm",
  ])("serves %s as a static asset without the function", (pathname) => {
    expect(isServerHandledPath(pathname)).toBe(false);
    expect(invokesFunction(pathname)).toBe(false);
  });
});
