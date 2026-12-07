import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { onRequest } from "../functions/[[path]]";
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
  ])("redirects %s %s permanently", async (method, url, destination) => {
    const response = await request(url, method);

    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(`https://walkthru.kalvoe.com${destination}`);
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(response.body).toBeNull();
    expect(updateSession).not.toHaveBeenCalled();
    expect(handleServerRequest).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ["POST", "https://walkthru.tools/api/stripe/webhook"],
    ["GET", "https://walkthru.tools/api/stripe/webhook"],
    ["GET", "https://walkthru.tools/.well-known/apple-app-site-association"],
    ["GET", "https://walkthru.kalvoe.com/walkthroughs/abc"],
    ["GET", "https://walkthru.pages.dev/walkthroughs/abc"],
    ["GET", "https://walkthru.vercel.app/walkthroughs/abc"],
    ["GET", "http://localhost:3000/walkthroughs/abc"],
    ["POST", "https://walkthru.tools/api/other"],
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
