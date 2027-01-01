import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { onRequest } from "../../functions/[[path]]";
import { SECURITY_HEADERS } from "./security-headers";

const header = (key: string) => SECURITY_HEADERS.find((h) => h.key === key)?.value;

describe("security headers", () => {
  it("blocks framing, sniffing and plugins, and forces HTTPS", () => {
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Content-Security-Policy")).toContain("frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  });

  it.each(["/guest", "/guest/"])("sets no-referrer on the guest page at %s", async (path) => {
    const response = await onRequest({
      request: new Request(`https://walkthru.example${path}?token=legacy`),
      env: {},
      next: async () => new Response("Guest page"),
      waitUntil: () => {},
    });
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("keeps camera, microphone and sensors working for Walkthru itself", () => {
    const policy = header("Permissions-Policy") ?? "";
    for (const feature of ["camera", "microphone", "geolocation", "accelerometer", "gyroscope", "magnetometer"]) {
      expect(policy).toContain(`${feature}=(self)`);
    }
  });

  it("limits scripts, connections, frames and workers to the required sources", () => {
    const csp = header("Content-Security-Policy")!;
    const directives = new Map(csp.split("; ").map((line) => {
      const [name, ...sources] = line.split(" ");
      return [name, sources] as const;
    }));
    expect(directives.get("default-src")).toEqual(["'self'"]);
    const callbackHtml = readFileSync("public/google-connected.html", "utf8");
    const callbackScript = callbackHtml.match(/<script>([\s\S]*?)<\/script>/)![1];
    const callbackHash = createHash("sha256").update(callbackScript).digest("base64");
    expect(directives.get("script-src")).toEqual([
      "'self'", "'wasm-unsafe-eval'", `'sha256-${callbackHash}'`, "https://challenges.cloudflare.com",
      "https://accounts.google.com/gsi/client", "https://apis.google.com",
    ]);
    expect(directives.get("connect-src")).toContain("wss://cvamwtpsuvxvjdnotbeg.supabase.co");
    expect(directives.get("connect-src")).toContain("https://*.r2.cloudflarestorage.com");
    expect(directives.get("connect-src")).toEqual(expect.arrayContaining([
      "https://graph.microsoft.com",
      "https://*.sharepoint.com",
      "https://*.1drv.com",
      "https://*.livefilestore.com",
      "https://*.microsoftpersonalcontent.com",
      "https://api.onedrive.com",
    ]));
    expect(directives.get("frame-src")).toContain("https://challenges.cloudflare.com");
    // The check that a person is signing in (vendor/survey-home/humanCheck.js).
    expect(directives.get("frame-src")).toContain("https://accounts.kalvoe.com");
    expect(directives.get("worker-src")).toEqual(["'self'", "blob:"]);
    for (const name of ["style-src", "img-src", "media-src", "form-action"]) {
      expect(directives.get(name)).toContain("'self'");
    }
    const staticHeaders = readFileSync("public/_headers", "utf8");
    for (const { key, value } of SECURITY_HEADERS) {
      expect(staticHeaders).toContain(`  ${key}: ${value}\n`);
    }
  });
});

it.each(["/teams", "/teams/", "/teams/setup", "/teams-copy", "/"])("scopes Teams framing for %s", async (path) => {
  const response = await onRequest({
    request: new Request(`https://walkthru.example${path}`),
    env: {},
    next: async () => new Response("Walkthru", {
      headers: {
        "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'",
      },
    }),
    waitUntil: () => {},
  });
  const teams = path === "/teams" || path === "/teams/";
  expect(response.headers.get("X-Frame-Options")).toBe(teams ? null : "DENY");
  expect(response.headers.get("Content-Security-Policy")).toContain(teams
    ? "frame-ancestors https://teams.microsoft.com https://*.teams.microsoft.com https://*.skype.com"
    : "frame-ancestors 'none'");
});
