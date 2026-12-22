import { describe, expect, it, vi } from "vitest";
import { cookies, headers } from "@/lib/web-runtime/headers";
import { runWithRequestContext } from "@/lib/web-runtime/request-context";
import { NextRequest, NextResponse } from "@/lib/web-runtime/server";
import { handleServerRequest, isServerHandledPath } from "./api-router";

describe("web-runtime request context & server shims", () => {
  it("reads request cookies/headers and collects Set-Cookie headers cleanly", async () => {
    const req = new Request("https://walkthru.kalvoe.com/api/test", {
      headers: {
        cookie: "sb-access=abc123; theme=dark",
        "x-forwarded-host": "walkthru.kalvoe.com",
      },
    });

    const { result, setCookieHeaders } = await runWithRequestContext(
      { request: req },
      async () => {
        const cookieStore = await cookies();
        const hdrs = await headers();
        cookieStore.set("sign_in_email", "user@example.com", {
          httpOnly: true,
          sameSite: "lax",
          maxAge: 120,
          path: "/auth",
        });
        return {
          existing: cookieStore.get("sb-access")?.value,
          allCount: cookieStore.getAll().length,
          host: hdrs.get("x-forwarded-host"),
        };
      },
    );

    expect(result.existing).toBe("abc123");
    expect(result.allCount).toBe(3);
    expect(result.host).toBe("walkthru.kalvoe.com");
    expect(setCookieHeaders).toHaveLength(1);
    expect(setCookieHeaders[0]).toContain("sign_in_email=user%40example.com");
    expect(setCookieHeaders[0]).toContain("HttpOnly");
    expect(setCookieHeaders[0]).toContain("SameSite=Lax");
  });

  it("supports NextRequest nextUrl/cookies and NextResponse json/redirect/next", async () => {
    const req = new NextRequest("https://walkthru.kalvoe.com/walkthroughs/123?tab=nodes", {
      headers: { cookie: "a=1" },
    });
    expect(req.nextUrl.pathname).toBe("/walkthroughs/123");
    expect(req.nextUrl.searchParams.get("tab")).toBe("nodes");
    expect(req.cookies.get("a")?.value).toBe("1");

    const jsonRes = NextResponse.json({ ok: true }, { status: 201 });
    expect(jsonRes.status).toBe(201);
    expect(await jsonRes.json()).toEqual({ ok: true });

    const redir = NextResponse.redirect("https://walkthru.kalvoe.com/auth", 302);
    expect(redir.status).toBe(302);
    expect(redir.headers.get("location")).toBe("https://walkthru.kalvoe.com/auth");

    const nextRes = NextResponse.next();
    expect(nextRes.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("Cloudflare/Vite unified api-router", () => {
  it("identifies server-handled paths vs SPA routes", () => {
    expect(isServerHandledPath("/api/workspace")).toBe(true);
    expect(isServerHandledPath("/api/_actions/app%2Factions%2Fnode-actions/createNode")).toBe(true);
    expect(isServerHandledPath("/auth/callback")).toBe(true);
    expect(isServerHandledPath("/manifest.webmanifest")).toBe(true);
    expect(
      isServerHandledPath("/storage/v1/object/sign/walkthrough-assets/floor.pdf"),
    ).toBe(true);

    expect(isServerHandledPath("/")).toBe(false);
    expect(isServerHandledPath("/walkthroughs/abc")).toBe(false);
    expect(isServerHandledPath("/auth")).toBe(false);
    expect(isServerHandledPath("/try")).toBe(false);
  });

  it("serves /manifest.webmanifest as valid PWA manifest JSON", async () => {
    const res = await handleServerRequest(
      new Request("https://walkthru.kalvoe.com/manifest.webmanifest"),
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect(res!.headers.get("content-type")).toContain("application/manifest+json");
    expect(res!.headers.get("cache-control")).toBe("public, max-age=86400");
    const json = (await res!.json()) as { name?: string; icons?: unknown[] };
    expect(json.name).toBe("Walkthru");
    expect(Array.isArray(json.icons)).toBe(true);
  });

  it("returns 404 for unknown server action modules and rejects GET on /api/_actions", async () => {
    const getRes = await handleServerRequest(
      new Request("https://walkthru.kalvoe.com/api/_actions/app%2Factions%2Fnode-actions/createNode"),
    );
    expect(getRes?.status).toBe(405);

    const postRes = await handleServerRequest(
      new Request("https://walkthru.kalvoe.com/api/_actions/does-not-exist/fn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ args: [] }),
      }),
    );
    expect(postRes?.status).toBe(404);
  });

  it("returns null for non-API SPA routes so Cloudflare Pages serves static assets", async () => {
    const res = await handleServerRequest(
      new Request("https://walkthru.kalvoe.com/walkthroughs/abc"),
    );
    expect(res).toBeNull();
  });

  it("exposes enabled server OAuth providers from /api/_page-data/auth-state and bootstrap", async () => {
    const prev = process.env.AUTH_OAUTH_PROVIDERS;
    process.env.AUTH_OAUTH_PROVIDERS = "google,azure";
    try {
      const authStateRes = await handleServerRequest(
        new Request("https://walkthru.kalvoe.com/api/_page-data/auth-state"),
      );
      expect(authStateRes?.status).toBe(200);
      const authState = (await authStateRes!.json()) as { oauthProviders?: string[] };
      expect(authState.oauthProviders).toEqual(["google", "azure"]);

      const bootstrapRes = await handleServerRequest(
        new Request("https://walkthru.kalvoe.com/api/_page-data/bootstrap"),
      );
      expect(bootstrapRes?.status).toBe(200);
      const bootstrap = (await bootstrapRes!.json()) as { oauthProviders?: string[] };
      expect(bootstrap.oauthProviders).toEqual(["google", "azure"]);
    } finally {
      if (prev === undefined) {
        delete process.env.AUTH_OAUTH_PROVIDERS;
      } else {
        process.env.AUTH_OAUTH_PROVIDERS = prev;
      }
    }
  });

  it("answers 503, not signed out, while the sign-in service is down", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test_key");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("runtime canceled this request"); }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const accessToken = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: "u1", exp })}.c2ln`;
    const session = encode({ access_token: accessToken, refresh_token: "r", expires_at: exp, expires_in: 3600, token_type: "bearer", user: { id: "u1" } });
    try {
      // One route sends signed-out people to sign-in, the other answers 401.
      for (const path of ["walk-1/details", "walk-1/node-list"]) {
        const res = await handleServerRequest(
          new Request(`https://walkthru.example/api/walkthroughs/${path}`, {
            headers: { cookie: `sb-example-auth-token=base64-${session}` },
          }),
        );
        expect(res?.status).toBe(503);
        expect(await res?.json()).toEqual({ error: "session_check_unavailable" });
      }
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("answers signed-out data requests with 401, and sends only an opened page to sign-in", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key";
    try {
      const workspaceRes = await handleServerRequest(
        new Request("https://walkthru.kalvoe.com/api/workspace"),
      );
      expect(workspaceRes?.status).toBe(401);
      expect(await workspaceRes?.json()).toEqual({ error: "Unauthorized" });

      const homeRes = await handleServerRequest(
        new Request("https://walkthru.kalvoe.com/api/walkthroughs/home", {
          headers: { "sec-fetch-mode": "navigate" },
        }),
      );
      expect(homeRes?.status).toBe(307);
      expect(homeRes?.headers.get("location")).toBe("https://walkthru.kalvoe.com/auth");
    } finally {
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevKey;
    }
  });
});
