import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { onRequest } from "../functions/[[path]]";
import { redirectLegacySpa } from "./lib/legacy-domain-redirect";
import { proxy } from "./proxy";

const { updateSession, handleServerRequest } = vi.hoisted(() => ({
  updateSession: vi.fn(() => NextResponse.next()),
  handleServerRequest: vi.fn(() => new Response("webhook")),
}));

vi.mock("@/utils/supabase/middleware", () => ({ updateSession }));
vi.mock("./server/api-router", () => ({
  handleServerRequest,
  isServerHandledPath: (pathname: string) => pathname === "/api/stripe/webhook",
}));

const next = vi.fn(() => Promise.resolve(new Response("asset")));

beforeEach(() => vi.clearAllMocks());

describe.each([
  { name: "Next.js proxy", request: (url: string, method: string) => proxy(new NextRequest(url, { method })) },
  {
    name: "Pages function",
    request: (url: string, method: string) =>
      onRequest({ request: new Request(url, { method }), env: {}, next, waitUntil: vi.fn() }),
  },
])("$name legacy redirects", ({ request, name }) => {
  it.each([
    ["GET", "https://walkthru.tools/walkthroughs/abc?tab=notes", "/walkthroughs/abc?tab=notes"],
    ["GET", "https://www.walkthru.tools/", "/"],
    ["HEAD", "https://WWW.WALKTHRU.TOOLS//assets/a%20b.pdf?q=%2F&q=a+b", "//assets/a%20b.pdf?q=%2F&q=a+b"],
    ["GET", "https://walkthru.tools/auth", "/auth"],
    ["GET", "https://walkthrough-ashen.vercel.app/walkthroughs/abc", "/walkthroughs/abc"],
    ["GET", "https://walkthru.tools/auth?view=create", "/auth?view=create"],
  ])("redirects %s %s permanently", async (method, url, destination) => {
    const response = await request(url, method);

    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(`https://walkthru.kalvoe.com${destination}`);
    expect(response.headers.get("cache-control")).toBe(new URL(url).search ? "no-store" : "public, max-age=3600");
    expect(response.body).toBeNull();
    expect(updateSession).not.toHaveBeenCalled();
    expect(handleServerRequest).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ["POST", "https://walkthru.tools/api/stripe/webhook"],
    ["GET", "https://walkthru.tools/api/stripe/webhook"],
    ["GET", "https://walkthru.tools/api/stripe/webhook/"],
    ["GET", "https://walkthru.tools/auth/callback?code=abc"],
    ["GET", "https://walkthru.tools/auth/confirm"],
    ["GET", "https://walkthru.tools/walkthroughs/abc?state=abc"],
    ["GET", "https://walkthru.tools/.well-known/apple-app-site-association"],
    ["GET", "https://walkthru.kalvoe.com/walkthroughs/abc"],
    ["GET", "https://walkthru.pages.dev/walkthroughs/abc"],
    ["GET", "https://walkthru.vercel.app/walkthroughs/abc"],
    ["GET", "http://localhost:3000/walkthroughs/abc"],
    ["POST", "https://walkthru.tools/api/other"],
    ["GET", "https://walkthru.tools/api/_page-data/bootstrap"],
    ["GET", "https://walkthru.tools/api/_page-data/auth-state"],
    ["GET", "https://walkthru.tools/manifest.webmanifest"],
    ["GET", "https://walkthru.tools/assets/rolldown-runtime-abc123.js"],
    ["GET", "https://www.walkthru.tools/assets/app-abc123.css"],
    ["GET", "https://walkthru.tools/cmaps/UniGB-UCS2-H.bcmap"],
    ["GET", "https://walkthru.tools/standard_fonts/FoxitSans.pfb"],
    ["GET", "https://walkthru.tools/wasm/openjpeg.wasm"],
    ["GET", "https://walkthru.tools/storage/v1/object/sign/walkthrough-assets/a/b.png?width=64"],
  ])("keeps normal handling for %s %s", async (method, url) => {
    const response = await request(url, method);

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    if (name === "Next.js proxy") {
      expect(updateSession).toHaveBeenCalledOnce();
    } else if (url.endsWith("/api/stripe/webhook")) {
      expect(handleServerRequest).toHaveBeenCalledOnce();
    } else {
      expect(next).toHaveBeenCalledOnce();
    }
  });
});

describe("legacy SPA redirects", () => {
  function browserAt(href: string) {
    const frame = {};
    return {
      self: frame,
      top: frame,
      navigator: { onLine: true },
      location: { href, replace: vi.fn() },
    };
  }

  it.each([
    ["https://walkthru.tools/", "/"],
    ["https://www.walkthru.tools/walkthroughs/123?tab=notes#sec", "/walkthroughs/123?tab=notes#sec"],
    ["https://walkthru.tools/auth", "/auth"],
    ["https://walkthru.tools/auth?view=create", "/auth?view=create"],
  ])("replaces the current location for %s", (url, path) => {
    const browser = browserAt(url);
    expect(redirectLegacySpa(browser)).toBe(true);
    expect(browser.location.replace).toHaveBeenCalledExactlyOnceWith(`https://walkthru.kalvoe.com${path}`);
  });

  it.each([
    "https://walkthru.kalvoe.com/",
    "http://walkthru.tools/",
    "https://walkthru.tools/auth/callback",
    "https://walkthru.tools/auth/confirm",
    "https://walkthru.tools/auth?code=abc",
    "https://walkthru.tools/.well-known/apple-app-site-association",
    "https://walkthru.tools/api/other",
    "https://walkthru.tools/?code=abc",
    "https://walkthru.tools/?token_hash=abc",
    "https://walkthru.tools/#access_token=abc",
    "https://walkthru.tools/#?refresh_token=abc",
  ])("keeps the current location for %s", (url) => {
    const browser = browserAt(url);
    expect(redirectLegacySpa(browser)).toBe(false);
    expect(browser.location.replace).not.toHaveBeenCalled();
  });

  it("skips iframes, offline clients, and native shells", () => {
    const browser = browserAt("https://walkthru.tools/");
    expect(redirectLegacySpa({ ...browser, top: null })).toBe(false);
    expect(redirectLegacySpa({ ...browser, navigator: { ...browser.navigator, onLine: false } })).toBe(false);
    expect(redirectLegacySpa({ ...browser, ReactNativeWebView: {} })).toBe(false);
    expect(redirectLegacySpa({ ...browser, Capacitor: { isNativePlatform: () => true } })).toBe(false);
    expect(browser.location.replace).not.toHaveBeenCalled();
  });
});
