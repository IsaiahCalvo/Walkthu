import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SIGN_IN_EMAIL_COOKIE } from "@/lib/sign-in-email-cookie";
import { handleServerRequest, isServerHandledPath } from "./api-router";
import vercelNodeHandler, { createVercelNodeHandler } from "./vercel-handler";

async function withServer(
  handler: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>,
) {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("Vercel Node.js API handler", () => {
  const envBackup = {
    AUTH_OAUTH_PROVIDERS: process.env.AUTH_OAUTH_PROVIDERS,
    NEXT_PUBLIC_RELEASE_CHANNEL: process.env.NEXT_PUBLIC_RELEASE_CHANNEL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(envBackup)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    vi.restoreAllMocks();
  });

  it("sends the response first, then keeps the call open for work after it when the platform has no waitUntil", async () => {
    let finishWork!: () => void;
    const work = new Promise<void>((resolve) => (finishWork = resolve));
    let handlerDone = false;
    const handler = createVercelNodeHandler({
      getEnv: () => ({}),
      handleRequest: async (_request, options) => {
        options?.waitUntil?.(work);
        return new Response("ok");
      },
    });

    await withServer(
      (req, res) => {
        void handler(req, res).then(() => {
          handlerDone = true;
        });
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/anything`);
        expect(await res.text()).toBe("ok");
        expect(handlerDone).toBe(false);
        finishWork();
        await work;
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(handlerDone).toBe(true);
      },
    );
  });

  it("serves /api/_page-data/auth-state and /api/_page-data/bootstrap with security headers", async () => {
    process.env.AUTH_OAUTH_PROVIDERS = "google,azure";
    process.env.NEXT_PUBLIC_RELEASE_CHANNEL = "nightly";

    await withServer(vercelNodeHandler, async (baseUrl) => {
      const authStateRes = await fetch(`${baseUrl}/api/_page-data/auth-state`, {
        headers: {
          cookie: `${SIGN_IN_EMAIL_COOKIE}=tester%40example.com`,
          "x-forwarded-proto": "https",
          "x-forwarded-host": "walkthu-nightly.vercel.app",
        },
      });
      expect(authStateRes.status).toBe(200);
      expect(authStateRes.headers.get("x-frame-options")).toBe("DENY");
      expect(authStateRes.headers.get("x-content-type-options")).toBe("nosniff");
      const authState = (await authStateRes.json()) as {
        typedEmail?: string;
        oauthProviders?: string[];
      };
      expect(authState.typedEmail).toBe("tester@example.com");
      expect(authState.oauthProviders).toEqual(["google", "azure"]);

      const bootstrapRes = await fetch(`${baseUrl}/api/_page-data/bootstrap`);
      expect(bootstrapRes.status).toBe(200);
      const bootstrap = (await bootstrapRes.json()) as {
        isNightly?: boolean;
        releaseChannel?: string;
        oauthProviders?: string[];
      };
      expect(bootstrap.isNightly).toBe(true);
      expect(bootstrap.releaseChannel).toBe("nightly");
      expect(bootstrap.oauthProviders).toEqual(["google", "azure"]);
    });
  });

  it("routes POST /api/_actions/app%2Fauth%2Factions/signInAction (encoded and decoded) and handles invalid JSON / empty bodies cleanly", async () => {
    await withServer(vercelNodeHandler, async (baseUrl) => {
      // Encoded %2F module path with malformed JSON -> 400 JSON from action-registry (not 404).
      const badJsonRes = await fetch(
        `${baseUrl}/api/_actions/app%2Fauth%2Factions/signInAction`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{not-json",
        },
      );
      expect(badJsonRes.status).toBe(400);
      expect(await badJsonRes.json()).toEqual({ ok: false, error: "Invalid JSON body." });

      // Edge-decoded slash module path with valid JSON args -> reaches signInAction (never 404).
      const decodedPathRes = await fetch(
        `${baseUrl}/api/_actions/app/auth/actions/signInAction`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ args: [] }),
        },
      );
      expect(decodedPathRes.status).not.toBe(404);
      const decodedPayload = (await decodedPathRes.json()) as { ok?: boolean; error?: string };
      expect(decodedPayload.ok).toBe(false);
      expect(typeof decodedPayload.error).toBe("string");

      // Missing email/password FormData redirects back to /auth with an error message
      // (and never returns 404).
      const form = new URLSearchParams();
      form.set("email", "");
      form.set("password", "");
      const missingFieldsRes = await fetch(
        `${baseUrl}/api/_actions/app%2Fauth%2Factions/signInAction`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        },
      );
      expect(missingFieldsRes.status).toBe(200);
      const missingPayload = (await missingFieldsRes.json()) as {
        ok?: boolean;
        __redirect?: string;
      };
      expect(missingPayload.ok).toBe(true);
      expect(missingPayload.__redirect).toMatch(/^\/auth\?error=/);
    });
  });

  it("preserves multiple Set-Cookie headers without collapsing them", async () => {
    const handler = createVercelNodeHandler({
      handleRequest: async (req) => {
        const bodyText = await req.text();
        const headers = new Headers({ "content-type": "application/json" });
        headers.append(
          "set-cookie",
          "sb-token-0=part-one; Path=/; HttpOnly; Secure; SameSite=Lax",
        );
        headers.append(
          "set-cookie",
          "sb-token-1=part-two; Path=/; HttpOnly; Secure; SameSite=Lax",
        );
        headers.append("set-cookie", "walkthru_sign_in_email=; Max-Age=0; Path=/auth");
        return new Response(JSON.stringify({ ok: true, echoed: JSON.parse(bodyText) }), {
          status: 200,
          headers,
        });
      },
    });

    await withServer(handler, async (baseUrl) => {
      const res = await fetch(
        `${baseUrl}/api/_actions/app%2Fauth%2Factions/signInAction`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ args: [{ email: "tester@example.com" }] }),
        },
      );
      expect(res.status).toBe(200);
      const cookies = res.headers.getSetCookie();
      expect(cookies).toHaveLength(3);
      expect(cookies[0]).toContain("sb-token-0=part-one");
      expect(cookies[1]).toContain("sb-token-1=part-two");
      expect(cookies[2]).toContain("walkthru_sign_in_email=");
      expect(await res.json()).toEqual({
        ok: true,
        echoed: { args: [{ email: "tester@example.com" }] },
      });
    });
  });

  it("keeps non-API SPA routes returning null from handleServerRequest and returns 404 JSON if invoked directly", async () => {
    expect(isServerHandledPath("/auth")).toBe(false);
    expect(isServerHandledPath("/try")).toBe(false);
    expect(isServerHandledPath("/walkthroughs/abc")).toBe(false);
    expect(
      await handleServerRequest(new Request("https://walkthu-nightly.vercel.app/auth")),
    ).toBeNull();

    await withServer(vercelNodeHandler, async (baseUrl) => {
      const directRes = await fetch(`${baseUrl}/auth`);
      expect(directRes.status).toBe(404);
      expect(await directRes.json()).toEqual({ error: "Not found." });
      expect(directRes.headers.get("x-frame-options")).toBe("DENY");
    });
  });

  it("returns 500 JSON without leaking stack details when an unexpected error is thrown", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createVercelNodeHandler({
      handleRequest: async () => {
        throw new Error("boom secret_value");
      },
    });

    await withServer(handler, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/_page-data/auth-state`);
      expect(res.status).toBe(500);
      const payload = (await res.json()) as { error?: string };
      expect(payload).toEqual({ error: "Internal server error." });
    });
  });
});
