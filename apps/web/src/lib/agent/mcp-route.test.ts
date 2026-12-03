import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleServerRequest } from "@/server/api-router";
import { hashAgentToken } from "./auth";
import { isOwnedPackageStoragePath } from "@/lib/suite/walk-package-load";
import { agentTools } from "./tools";

const ORIGIN = "https://walkthru.kalvoe.com";
const ACTOR = "11111111-1111-4111-8111-111111111111";
const FOREIGN = "22222222-2222-4222-8222-222222222222";
const WALK = "33333333-3333-4333-8333-333333333333";
const FLOOR = "44444444-4444-4444-8444-444444444444";
const COMPANY = "55555555-5555-4555-8555-555555555555";
const SAT = `sat_${"a".repeat(64)}`;
const JWT = "signed.user.jwt";
const authUser = { id: ACTOR, role: "authenticated", app_metadata: {}, email: "user@example.com" };

function appRequest(path: string, method = "GET", body?: unknown, token?: string, extra?: HeadersInit) {
  const headers = new Headers(extra);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return new Request(ORIGIN + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

async function serve(request: Request) {
  const response = await handleServerRequest(request);
  if (!response) throw new Error("Route not registered");
  return response;
}

function rpc(method: string, params?: unknown, token = JWT) {
  return serve(appRequest("/api/mcp", "POST", { jsonrpc: "2.0", id: 7, method, params }, token));
}

describe("Pages agent API", () => {
  let upstream: ReturnType<typeof vi.fn<typeof fetch>>;
  let link: Record<string, unknown> | null;
  let databaseResponse: (url: URL, init?: RequestInit) => Response | undefined;

  beforeEach(() => {
    databaseResponse = () => undefined;
    link = { user_id: ACTOR, status: "approved", scopes: ["read"], token_expires_at: "2099-12-01T12:00:00Z" };
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.example");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_DB_SCHEMA", "walkthru");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
    vi.stubEnv("WALKTHRU_AGENT_ALLOWED_ORIGINS", "https://allowed.example");
    upstream = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      const auth = new Headers(init?.headers).get("Authorization");
      if (url.pathname === "/auth/v1/user") {
        return auth === `Bearer ${JWT}` ? Response.json(authUser) : Response.json({}, { status: 401 });
      }
      if (url.pathname === `/auth/v1/admin/users/${ACTOR}`) return Response.json(authUser);
      if (url.pathname === "/rest/v1/agent_tokens") return Response.json(link ? [link] : []);
      const override = databaseResponse(url, init);
      if (override) return override;
      if (url.pathname === "/rest/v1/organization_members") return Response.json([{ organization_id: COMPANY }]);
      if (url.pathname === "/rest/v1/walkthroughs" && url.searchParams.get("id") === `eq.${WALK}`) {
        return Response.json([{
          id: WALK, owner_id: ACTOR, name: "Office", status: "draft", organization_id: COMPANY,
        }]);
      }
      return Response.json([]);
    });
    vi.stubGlobal("fetch", upstream);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function query(table: string) {
    const request = upstream.mock.calls.find(([input]) => new URL(String(input)).pathname === `/rest/v1/${table}`);
    if (!request) throw new Error(`Missing database query for ${table}`);
    return { url: new URL(String(request[0])), headers: new Headers(request[1]?.headers), init: request[1] };
  }

  it("discovers the real Pages endpoint and negotiates protocol and tools", async () => {
    const discovery = await serve(appRequest("/api/mcp"));
    expect(await discovery.json()).toMatchObject({ transport: "streamable-http", capabilities: { tools: {} } });
    const init = await rpc("initialize", {
      protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" },
    });
    expect(await init.json()).toMatchObject({ id: 7, result: { protocolVersion: "2025-06-18" } });
    const notify = await serve(appRequest("/api/mcp", "POST", { jsonrpc: "2.0", method: "notifications/initialized" }, JWT));
    expect(notify.status).toBe(202);
    expect(await notify.text()).toBe("");
    const list = await rpc("tools/list");
    expect((await list.json()).result.tools).toEqual(agentTools);
    expect(agentTools).toHaveLength(16);
    expect(agentTools.find(({ name }) => name === "walkthru_list_nodes")?.inputSchema.required).toEqual(["walkthroughId"]);
  });

  it("applies the Origin allowlist and excludes cookies from remote MCP", async () => {
    const blocked = await serve(appRequest("/api/mcp", "OPTIONS", undefined, undefined, { Origin: "https://blocked.example" }));
    expect(blocked.status).toBe(403);
    const allowed = await serve(appRequest("/api/mcp", "OPTIONS", undefined, undefined, { Origin: "https://allowed.example" }));
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("https://allowed.example");
    const unauthenticated = await serve(appRequest("/api/mcp", "POST", { jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("WWW-Authenticate")).toContain("Bearer");
    const crossSiteCookie = await serve(appRequest("/api/agent/tools", "POST", { name: "walkthru_whoami" }, undefined, {
      Origin: "https://allowed.example", "X-Walkthru-WebMCP": "1", Cookie: "session=test",
    }));
    expect(crossSiteCookie.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("uses the signed-in browser's cookie only from the same origin", async () => {
    const cookie = encodeURIComponent(JSON.stringify({
      access_token: JWT, refresh_token: "refresh", expires_at: Math.floor(Date.now() / 1000) + 1800,
      user: authUser,
    }));
    const response = await serve(appRequest("/api/agent/tools", "POST", { name: "walkthru_whoami" }, undefined, {
      Origin: ORIGIN, "Sec-Fetch-Site": "same-origin", "X-Walkthru-WebMCP": "1",
      Cookie: `sb-database-auth-token=${cookie}`,
    }));
    expect(response.status).toBe(200);
    const { content } = await response.json();
    expect(JSON.parse(content[0].text)).toEqual({
      userId: ACTOR, authentication: "session", scopes: ["read", "write"],
    });
  });

  it("creates a Category with fields and defaults under the authenticated template owner", async () => {
    databaseResponse = (url, init) => {
      if (url.pathname === "/rest/v1/templates") return Response.json([{
        id: WALK, owner_id: ACTOR, organization_id: null, name: "Cameras",
      }]);
      if (url.pathname === "/rest/v1/node_types" && init?.method === "POST") {
        return Response.json({ id: FLOOR, ...JSON.parse(String(init.body)) });
      }
      return undefined;
    };
    const response = await serve(appRequest(`/api/agent/templates/${WALK}/categories`, "POST", {
      name: "  Camera ", color: "#EEFF00", icon: "camera",
      fields: { indoor: { type: "boolean" } }, defaults: { indoor: true },
    }, JWT));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ category: {
      id: FLOOR, name: "Camera", color: "#eeff00", icon: "camera",
      ownerId: ACTOR, templateId: WALK, fields: { indoor: { type: "boolean" } }, defaults: { indoor: true },
    } });
    expect(query("templates").url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
  });

  it("denies walkthrough creation at the account limit before issuing an insert", async () => {
    databaseResponse = (url, init) => url.pathname === "/rest/v1/walkthroughs" && init?.method === "HEAD"
      ? new Response(null, { headers: { "Content-Range": "*/1000" } })
      : undefined;
    const response = await serve(appRequest("/api/agent/walkthroughs", "POST", { name: "Over limit" }, JWT));
    expect(response.status).toBe(409);
    expect(query("walkthroughs").url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
    expect(upstream.mock.calls.some(([input, init]) =>
      String(input).includes("/rest/v1/walkthroughs") && init?.method === "POST")).toBe(false);
  });

  it("returns transport errors for malformed messages and does not execute notifications", async () => {
    const response = await serve(new Request(`${ORIGIN}/api/mcp`, {
      method: "POST",
      headers: { Authorization: `Bearer ${JWT}`, "Content-Type": "application/json" },
      body: "{",
    }));
    expect(await response.json()).toMatchObject({ id: null, error: { code: -32700 } });
    const tooLarge = await serve(appRequest("/api/mcp", "POST", "z".repeat(65_536), JWT));
    expect(tooLarge.status).toBe(413);
    const unknown = await rpc("missing");
    expect(await unknown.json()).toMatchObject({ id: 7, error: { code: -32601 } });
    const invalid = await rpc("tools/call", { name: "walkthru_create_template", arguments: { name: "Example", ownerId: FOREIGN } });
    expect(await invalid.json()).toMatchObject({ id: 7, result: { isError: true } });
    const notification = await serve(appRequest("/api/mcp", "POST", {
      jsonrpc: "2.0", method: "tools/call", params: { name: "walkthru_create_template", arguments: { name: "Example" } },
    }, JWT));
    expect(notification.status).toBe(202);
    expect(upstream.mock.calls.some(([input]) => String(input).includes("/rest/"))).toBe(false);
  });

  it("authenticates JWTs with Supabase and keeps their company-aware database client under RLS", async () => {
    const response = await serve(appRequest("/api/agent/walkthroughs?limit=2&offset=4", "GET", undefined, JWT));
    expect(await response.json()).toEqual({ items: [], nextOffset: null });
    const { url, headers } = query("walkthroughs");
    expect(headers.get("Authorization")).toBe(`Bearer ${JWT}`);
    expect(headers.get("Accept-Profile")).toBe("walkthru");
    expect(url.searchParams.get("or")).toBe(`(and(organization_id.is.null,owner_id.eq.${ACTOR}),organization_id.in.(${COMPANY}))`);
    expect(url.searchParams.get("offset")).toBe("4");
    expect(url.searchParams.get("limit")).toBe("3");
  });

  it("hashes the SAT, scopes database reads to its owner, and rejects writes with the current issuer scope", async () => {
    const response = await rpc("tools/call", { name: "walkthru_list_nodes", arguments: { walkthroughId: WALK } }, SAT);
    expect(await response.json()).toMatchObject({ result: { content: [{ text: '{"items":[],"nextOffset":null}' }] } });
    const lookup = query("agent_tokens");
    expect(lookup.url.searchParams.get("token_hash")).toBe(`eq.${await hashAgentToken(SAT)}`);
    expect(lookup.url.href).not.toContain(SAT);
    expect(lookup.url.searchParams.get("status")).toBe("eq.approved");
    expect(lookup.url.searchParams.get("token_expires_at")).toMatch(/^gt\./);
    expect(lookup.headers.get("Accept-Profile")).toBe("public");
    expect(query("walkthroughs").url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
    expect(query("nodes").url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
    const write = await serve(appRequest("/api/agent/templates", "POST", { name: "Denied" }, SAT));
    expect(write.status).toBe(403);
    expect(upstream.mock.calls.some(([input]) => String(input).includes("/rest/v1/templates"))).toBe(false);
  });

  it.each([
    null,
    { user_id: ACTOR, status: "revoked", scopes: ["read"], token_expires_at: "2099-12-01T12:00:00Z" },
    { user_id: ACTOR, status: "approved", scopes: ["read"], token_expires_at: "2020-12-01T12:00:00Z" },
    { user_id: ACTOR, status: "approved", scopes: [], token_expires_at: "2099-12-01T12:00:00Z" },
  ])("rejects absent, revoked, expired and unauthorized SAT records", async (record) => {
    link = record;
    const response = await rpc("tools/list", undefined, SAT);
    expect(response.status).toBe(401);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("stops before querying children on an inaccessible walk and before writing on an unrelated floor", async () => {
    const foreign = await serve(appRequest(`/api/agent/walkthroughs/${FOREIGN}/nodes`, "GET", undefined, SAT));
    expect(foreign.status).toBe(404);
    expect(upstream.mock.calls.some(([input]) => String(input).includes("/rest/v1/nodes"))).toBe(false);
    const create = await serve(appRequest(`/api/agent/walkthroughs/${WALK}/nodes`, "POST", {
      floorId: FLOOR, pageIndex: 0, xPct: 0.5, yPct: 0.5,
    }, JWT));
    expect(create.status).toBe(404);
    expect(query("floors").url.searchParams.get("walkthrough_id")).toBe(`eq.${WALK}`);
    expect(upstream.mock.calls.some(([input]) => String(input).includes("/rpc/"))).toBe(false);
  });

  it("keeps authenticated download links free of credentials", async () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
    vi.stubEnv("WALKTHROUGH_NIGHTLY_TESTER_EMAILS", "user@example.com");
    const response = await rpc("tools/call", { name: "walkthru_export_kvjob", arguments: { walkthroughId: WALK } });
    const body = await response.json();
    expect(body).toHaveProperty("result.content");
    expect(JSON.parse(body.result.content[0].text)).toEqual({
      downloadUrl: `${ORIGIN}/api/agent/walkthroughs/${WALK}/kvjob`, fileName: "Office.kvjob",
    });
    const download = await serve(appRequest(`/api/agent/walkthroughs/${WALK}/kvjob`));
    expect(download.status).toBe(401);
  });
});

describe("privileged package storage access", () => {
  it("requires the owner's exact walk prefix and rejects encoded traversal", () => {
    const prefix = `${ACTOR}/${WALK}/`;
    expect(isOwnedPackageStoragePath(prefix + "source/asset/v1/Level%201.pdf", ACTOR, WALK)).toBe(true);
    for (const path of [
      prefix + "%2e%2e/secret.pdf", prefix + "folder%2fsecret.pdf", prefix + "folder/%5Csecret.pdf",
      `${FOREIGN}/${WALK}/file.pdf`, `${ACTOR}/${FOREIGN}/file.pdf`,
    ]) {
      expect(isOwnedPackageStoragePath(path, ACTOR, WALK)).toBe(false);
    }
  });
});
