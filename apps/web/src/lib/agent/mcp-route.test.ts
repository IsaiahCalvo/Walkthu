import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleServerRequest } from "@/server/api-router";
import { hashAgentToken } from "./auth";
import { isOwnedPackageStoragePath } from "@/lib/suite/walk-package-load";
import { KVJOB_NODES_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-nodes-left-out";
import * as audioAuthorization from "@/lib/audio-upload-authorization";
import * as audioFinalization from "@/lib/audio-upload-finalization";
import * as transcription from "@/lib/transcribe-authorized-recording";
import { agentTools, MAX_AGENT_PLAN_BYTES } from "./tools";

const ORIGIN = "https://walkthru.kalvoe.com";
const ACTOR = "11111111-1111-4111-8111-111111111111";
const FOREIGN = "22222222-2222-4222-8222-222222222222";
const WALK = "33333333-3333-4333-8333-333333333333";
const FLOOR = "44444444-4444-4444-8444-444444444444";
const COMPANY = "55555555-5555-4555-8555-555555555555";
const SAT = `sat_${"a".repeat(64)}`;
const JWT = "signed.user.jwt";
const SUITE_EXCHANGE = "https://cvamwtpsuvxvjdnotbeg.supabase.co/functions/v1/suite-entitlement/exchange";
const TEST_EXCHANGE = "https://issuer.example/functions/v1/suite-entitlement/exchange";
const OVERRIDE_EXCHANGE = "https://override.example/suite-entitlement/exchange";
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
  let exchangeResponse: () => Response;
  let databaseResponse: (url: URL, init?: RequestInit) => Response | undefined;

  beforeEach(() => {
    databaseResponse = () => undefined;
    exchangeResponse = () => Response.json({
      userId: ACTOR, access: "read", allowedApps: ["walkthru"], jwt: JWT, expiresIn: 300,
    });
    link = { user_id: ACTOR, status: "approved", scopes: ["read"], token_expires_at: "2099-12-01T12:00:00Z" };
    vi.stubEnv("KALVOE_AGENT_AUTH_URL", undefined);
    vi.stubEnv("KALVOE_SUITE_API_URL", undefined);
    vi.stubEnv("KALVOE_SUITE_KEY", undefined);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.example");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_DB_SCHEMA", "walkthru");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
    vi.stubEnv("WALKTHRU_AGENT_ALLOWED_ORIGINS", "https://allowed.example");
    upstream = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      const auth = new Headers(init?.headers).get("Authorization");
      if ([SUITE_EXCHANGE, TEST_EXCHANGE, OVERRIDE_EXCHANGE].includes(url.href)) {
        expect(url.pathname).toMatch(/\/suite-entitlement\/exchange$/);
        expect(init?.method).toBe("POST");
        expect(new Headers(init?.headers).get("x-kalvoe-suite-key")).toBe("test-suite-key");
        expect(JSON.parse(String(init?.body))).toEqual({ token: SAT, app: "walkthru" });
        return exchangeResponse();
      }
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
    vi.restoreAllMocks();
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
    expect(agentTools).toHaveLength(22);
    expect(agentTools.find(({ name }) => name === "walkthru_list_nodes")?.inputSchema.required).toEqual(["walkthroughId"]);
  });

  it.each(["walkthru.kalvoe.com", "walkthru.tools"])("serves public resource metadata on %s", async (host) => {
    const origin = `https://${host}`;
    for (const suffix of ["/api/mcp", "/mcp"]) {
      const result = await serve(new Request(`${origin}/.well-known/oauth-protected-resource${suffix}`));
      expect(result.status).toBe(200);
      expect(result.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(await result.json()).toEqual({
        resource: `${origin}/api/mcp`,
        authorization_servers: ["https://cvamwtpsuvxvjdnotbeg.supabase.co/auth/v1"],
        bearer_methods_supported: ["header"],
        scopes_supported: ["read", "write"],
      });
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("asks a read-only SAT to reconnect with write approval", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "configured");
    const read = await rpc("tools/call", { name: "walkthru_whoami" }, SAT);
    expect(read.status).toBe(200);
    const write = await rpc("tools/call", { name: "walkthru_create_template", arguments: { name: "Denied" } }, SAT);
    expect(write.status).toBe(403);
    expect(write.headers.get("WWW-Authenticate")).toContain('error="insufficient_scope", scope="write"');
    expect(await write.json()).toMatchObject({
      id: 7,
      error: {
        message: expect.stringContaining("approve write access"),
        data: { error: "insufficient_scope", scope: "write" },
      },
    });
    expect(upstream.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("applies the Origin allowlist and excludes cookies from remote MCP", async () => {
    const blocked = await serve(appRequest("/api/mcp", "OPTIONS", undefined, undefined, { Origin: "https://blocked.example" }));
    expect(blocked.status).toBe(403);
    const allowed = await serve(appRequest("/api/mcp", "OPTIONS", undefined, undefined, { Origin: "https://allowed.example" }));
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("https://allowed.example");
    const unauthenticated = await serve(appRequest("/api/mcp", "POST", { jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("WWW-Authenticate")).toBe(
      `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
    );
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
      name: "  Camera ", color: "#EEFF00", icon: "CA",
      fields: { indoor: { type: "boolean" } }, defaults: { indoor: true },
    }, JWT));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ category: {
      id: FLOOR, name: "Camera", color: "#eeff00", icon: "CA",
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

  it("reads a new walkthrough back after the insert, which the read rule hides inside it", async () => {
    const made: Record<string, unknown>[] = [];
    databaseResponse = (url, init) => {
      if (url.pathname !== "/rest/v1/walkthroughs") return undefined;
      if (init?.method === "HEAD") return new Response(null, { headers: { "Content-Range": "*/0" } });
      if (init?.method === "POST") {
        // The database refuses an insert that asks for its own row back.
        if (url.searchParams.has("select")) return Response.json({ code: "42501" }, { status: 403 });
        made.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 201 });
      }
      return Response.json({ ...made[0], version: 1 });
    };
    const response = await serve(appRequest("/api/agent/walkthroughs", "POST", { name: "New walk" }, JWT));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ walkthrough: { id: made[0]!.id, name: "New walk", ownerId: ACTOR } });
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

  it.each([{ apps: [] }, { apps: ["survey"] }])("rejects a SAT without Walkthru in its audience", async ({ apps }) => {
    link = { ...link, allowed_apps: apps };
    const response = await rpc("tools/list", undefined, SAT);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: { message: "This sign-in does not cover Walkthru. Connect again and allow Walkthru." },
    });
    expect(upstream.mock.calls).toHaveLength(1);
  });

  it.each([
    { suiteBase: undefined, override: undefined, expected: SUITE_EXCHANGE },
    { suiteBase: "https://issuer.example/functions/v1///", override: undefined, expected: TEST_EXCHANGE },
    { suiteBase: "https://issuer.example/functions/v1", override: OVERRIDE_EXCHANGE, expected: OVERRIDE_EXCHANGE },
  ])("uses the exchanged JWT for company queries via $expected", async ({ suiteBase, override, expected }) => {
    vi.stubEnv("KALVOE_SUITE_API_URL", suiteBase);
    vi.stubEnv("KALVOE_AGENT_AUTH_URL", override);
    vi.stubEnv("KALVOE_SUITE_KEY", "test-suite-key");
    link = { ...link, allowed_apps: ["walkthru"] };
    databaseResponse = (url) => url.pathname === "/rest/v1/walkthroughs"
      ? Response.json([{ id: WALK, owner_id: FOREIGN, organization_id: COMPANY }])
      : undefined;
    const response = await rpc("tools/call", { name: "walkthru_list_nodes", arguments: { walkthroughId: WALK } }, SAT);
    expect(await response.json()).toMatchObject({ result: { content: [{ text: '{"items":[],"nextOffset":null}' }] } });
    expect(upstream.mock.calls.some(([input]) => String(input) === expected)).toBe(true);
    for (const table of ["organization_members", "walkthroughs", "nodes"]) {
      expect(query(table).headers.get("Authorization")).toBe(`Bearer ${JWT}`);
    }
    expect(query("walkthroughs").url.searchParams.get("owner_id")).toBeNull();
    expect(query("walkthroughs").url.searchParams.get("or")).toContain(`organization_id.in.(${COMPANY})`);
    expect(upstream.mock.calls.some(([input]) => String(input).includes("/auth/v1/admin/"))).toBe(false);
  });

  it("fails closed when the exchanged JWT belongs to another user", async () => {
    vi.stubEnv("KALVOE_SUITE_KEY", "test-suite-key");
    link = { ...link, user_id: FOREIGN, allowed_apps: ["walkthru"] };
    exchangeResponse = () => Response.json({
      userId: FOREIGN, access: "read", allowedApps: ["walkthru"], jwt: JWT, expiresIn: 300,
    });
    const response = await rpc("tools/list", undefined, SAT);
    expect(response.status).toBe(401);
    expect(upstream.mock.calls).toHaveLength(3);
  });

  it.each([
    { userId: FOREIGN, allowedApps: ["walkthru"], status: 401 },
    { userId: ACTOR, allowedApps: ["survey"], status: 403 },
  ])("rejects an issuer grant with an invalid subject or audience", async ({ userId, allowedApps, status }) => {
    vi.stubEnv("KALVOE_SUITE_KEY", "test-suite-key");
    exchangeResponse = () => Response.json({ userId, access: "read", allowedApps, jwt: JWT, expiresIn: 300 });
    expect((await rpc("tools/list", undefined, SAT)).status).toBe(status);
    expect(upstream.mock.calls).toHaveLength(2);
  });

  it.each([
    { error: "invalid_token", status: 401 },
    { error: "invalid_audience", status: 403 },
    { error: "exchange_unavailable", status: 503 },
  ])("fails closed when Survey returns $error", async ({ error, status }) => {
    vi.stubEnv("KALVOE_SUITE_KEY", "test-suite-key");
    exchangeResponse = () => Response.json({ error }, { status });
    expect((await rpc("tools/list", undefined, SAT)).status).toBe(status);
    expect(upstream.mock.calls).toHaveLength(2);
  });

  it("refuses a redirect from Survey, asked for in the one way Cloudflare allows", async () => {
    vi.stubEnv("KALVOE_SUITE_KEY", "test-suite-key");
    exchangeResponse = () => new Response(null, { status: 302, headers: { location: "https://elsewhere.example" } });
    expect((await rpc("tools/list", undefined, SAT)).status).toBe(503);
    const exchange = upstream.mock.calls.find(([input]) => String(input).endsWith("/suite-entitlement/exchange"));
    // Cloudflare's fetch throws on "error" (KAL-979).
    expect(exchange?.[1]?.redirect).toBe("manual");
  });

  it("requires an exchange in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await rpc("tools/list", undefined, SAT);
    expect(response.status).toBe(503);
    expect(upstream.mock.calls).toHaveLength(1);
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

  it("validates the glyph length before a Category write", async () => {
    const response = await serve(appRequest(`/api/agent/templates/${WALK}/categories`, "POST", {
      name: "Camera", icon: "camera",
    }, JWT));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: expect.stringMatching(/glyph.*at most 2/i) });
    expect(upstream.mock.calls.some(([input]) => String(input).includes("/rest/v1/node_types"))).toBe(false);
  });

  it("creates a company template only for an active member", async () => {
    databaseResponse = (url, init) => url.pathname === "/rest/v1/templates" && init?.method === "POST"
      ? Response.json({ id: FLOOR, ...JSON.parse(String(init.body)) }) : undefined;
    const denied = await serve(appRequest("/api/agent/templates", "POST", { name: "Camera", organizationId: FOREIGN }, JWT));
    expect(denied.status).toBe(404);
    expect(upstream.mock.calls.some(([input]) => String(input).includes("/rest/v1/templates"))).toBe(false);
    const created = await serve(appRequest("/api/agent/templates", "POST", { name: "Camera", organizationId: COMPANY }, JWT));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ template: { organizationId: COMPANY, ownerId: ACTOR } });
  });

  it("writes a node's Location at creation and returns owned insert errors", async () => {
    link!.scopes = ["read", "write"];
    const args = { floorId: FLOOR, pageIndex: 0, xPct: 0.2, yPct: 0.3, location: " North wall " };
    const path = `/api/agent/walkthroughs/${WALK}/nodes`;
    databaseResponse = (url) => {
      if (url.pathname === "/rest/v1/floors") return Response.json([{ id: FLOOR }]);
      if (url.pathname === "/rest/v1/rpc/agent_create_node_at_location") return Response.json(true);
      if (url.pathname === "/rest/v1/nodes") return Response.json([{ id: FOREIGN, location: "North wall" }]);
      return undefined;
    };
    const created = await serve(appRequest(path, "POST", args, SAT));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ node: { location: "North wall" } });
    const insert = query("rpc/agent_create_node_at_location");
    expect(JSON.parse(String(insert.init?.body))).toMatchObject({ p_location: "North wall", p_owner_id: ACTOR });
    const previous = databaseResponse;
    databaseResponse = (url, init) => url.pathname === "/rest/v1/rpc/agent_create_owned_node"
      ? Response.json({ code: "23505", message: "duplicate node title" }, { status: 409 })
      : url.pathname === "/rest/v1/nodes" ? Response.json([]) : previous(url, init);
    const rejected = await serve(appRequest(path, "POST", { ...args, location: undefined }, SAT));
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toEqual({ error: "duplicate node title" });
  });

  it("upserts plain text through the node note RPC and reports a version conflict", async () => {
    const path = `/api/agent/walkthroughs/${WALK}/nodes/${FLOOR}/note`;
    databaseResponse = (url) => {
      if (url.pathname === "/rest/v1/nodes") return Response.json([{ id: FLOOR }]);
      if (url.pathname === "/rest/v1/rpc/upsert_walkthrough_note_content") {
        return Response.json([{ note_id: FOREIGN, updated_at: "now", version: 2 }]);
      }
      return undefined;
    };
    const readonly = await serve(appRequest(path, "POST", { text: "Denied" }, SAT));
    expect(readonly.status).toBe(403);
    const response = await serve(appRequest(path, "POST", { text: "Verify\nLabel", expectedVersion: 1 }, JWT));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ noteId: FOREIGN, updatedAt: "now", version: 2 });
    const args = JSON.parse(String(query("rpc/upsert_walkthrough_note_content").init?.body));
    expect(args).toMatchObject({ p_actor_id: ACTOR, p_walkthrough_id: WALK, p_node_id: FLOOR, p_expected_version: 1 });
    expect(JSON.parse(args.p_text)).toMatchObject({ content: [
      { type: "paragraph", content: [{ text: "Verify" }] },
      { type: "paragraph", content: [{ text: "Label" }] },
    ] });
    const previous = databaseResponse;
    databaseResponse = (url, init) => url.pathname === "/rest/v1/rpc/upsert_walkthrough_note_content"
      ? Response.json({ code: "PT409", message: "note version conflict" }, { status: 409 }) : previous(url, init);
    const conflict = await serve(appRequest(path, "POST", { text: "Stale", expectedVersion: 1 }, JWT));
    expect(conflict.status).toBe(409);
  });

  it("adds a PDF through MCP and returns the source PDF page count on get", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.addPage();
    const plan = await pdf.save();
    const storagePath = `${ACTOR}/${WALK}/source/${FOREIGN}/v1/plan.pdf`;
    databaseResponse = (url, init) => {
      if (url.pathname.endsWith("/rpc/get_walkthrough_storage_usage_bytes")) return Response.json(0);
      if (url.pathname.endsWith("/rpc/create_existing_floor_upload_scaffold") ||
          url.pathname.endsWith("/rpc/finalize_existing_floor_upload_scaffold")) return Response.json(true);
      if (url.pathname === "/rest/v1/floors") return Response.json([{ id: FLOOR, active_asset_id: FOREIGN }]);
      if (url.pathname === "/rest/v1/floor_assets") return Response.json([{ id: FOREIGN, floor_id: FLOOR, storage_path: storagePath, format: "pdf" }]);
      if (url.pathname.startsWith("/storage/v1/object/sign/") && init?.method === "POST") {
        return Response.json({ signedURL: `/object/sign/walkthrough-assets/${storagePath}?token=test` });
      }
      if (url.pathname.startsWith("/storage/v1/object")) {
        return init?.method === "POST" ? Response.json({ Key: storagePath })
          : new Response(new Uint8Array(plan), { headers: { "Content-Type": "application/pdf" } });
      }
      return undefined;
    };
    const created = await rpc("tools/call", { name: "walkthru_add_floor", arguments: {
      walkthroughId: WALK, name: "Level 1", levelIndex: 1,
      fileName: "floor.pdf", mimeType: "application/pdf", base64: Buffer.from(plan).toString("base64"),
    } });
    const result = await created.json();
    expect(JSON.parse(result.result.content[0].text)).toEqual({ floorId: expect.any(String), pageCount: 2 });
    expect(JSON.parse(String(query("rpc/create_existing_floor_upload_scaffold").init?.body)))
      .toMatchObject({ p_name: "Level 1", p_level_index: 1, p_format: "pdf" });
    const response = await serve(appRequest(`/api/agent/walkthroughs/${WALK}`, "GET", undefined, JWT));
    expect(await response.json()).toMatchObject({ floors: [{ id: FLOOR, pageCount: 2 }] });
  });

  it("validates and attests a PDF preview before activating the floor", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const plan = await pdf.save();
    const preview = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x10,
      0x03, 0x01, 0x11, 0x00, 0xff, 0xd9,
    ]);
    const token = "f".repeat(64);
    databaseResponse = (url, init) => {
      if (url.pathname.endsWith("/rpc/get_walkthrough_storage_usage_bytes")) return Response.json(0);
      if (url.pathname.endsWith("/rpc/get_pdf_first_page_preview_storage_version_token")) {
        return Response.json([{ storage_version_token: token }]);
      }
      if (url.pathname.endsWith("/rpc/attest_pdf_first_page_preview_version") ||
          url.pathname.includes("_existing_floor_pdf_upload_scaffold")) return Response.json(true);
      if (url.pathname.startsWith("/storage/v1/object")) {
        if (init?.method === "POST") return Response.json({ Key: "stored" });
        return new Response(preview, { headers: { "Content-Type": "image/jpeg" } });
      }
      return undefined;
    };
    const response = await serve(appRequest(`/api/agent/walkthroughs/${WALK}/floors`, "POST", {
      name: "Level 1", fileName: "plan.pdf", mimeType: "application/pdf",
      base64: Buffer.from(plan).toString("base64"), previewBase64: Buffer.from(preview).toString("base64"),
    }, JWT));
    expect(response.status).toBe(201);
    expect(JSON.parse(String(query("rpc/attest_pdf_first_page_preview_version").init?.body))).toMatchObject({
      p_width: 16, p_height: 16, p_byte_size: preview.length, p_storage_version_token: token,
    });
    const calls = upstream.mock.calls.map(([input]) => String(input));
    expect(calls.findIndex((url) => url.includes("attest_pdf_first_page_preview_version")))
      .toBeLessThan(calls.findIndex((url) => url.includes("finalize_existing_floor_pdf_upload_scaffold")));
  });

  it("rejects unsigned and mislabeled native multipart floor uploads before writing", async () => {
    const request = (token?: string) => {
      const form = new FormData();
      form.append("name", "Level 1");
      form.append("file", new File(["not a PNG"], "floor.png", { type: "image/png" }));
      return new Request(`${ORIGIN}/api/agent/walkthroughs/${WALK}/floors`, {
        method: "POST", body: form, headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    };
    expect((await serve(request())).status).toBe(401);
    expect((await serve(request(JWT))).status).toBe(400);
    expect(upstream.mock.calls.some(([input]) => String(input).includes("_existing_floor_upload_scaffold"))).toBe(false);
  });

  it("accepts a 10 MiB multipart plan and rejects a larger file before writing", async () => {
    const path = `/api/agent/walkthroughs/${WALK}/floors`;
    const pngHeader = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const pngRequest = (size: number, token = JWT) => {
      const form = new FormData();
      const bytes = new Uint8Array(size);
      bytes.set(pngHeader);
      form.append("name", "Level 1");
      form.append("file", new File([bytes], "plan.png", { type: "image/png" }));
      return new Request(ORIGIN + path, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
    };
    databaseResponse = (url) => {
      if (url.pathname.endsWith("/rpc/get_walkthrough_storage_usage_bytes")) return Response.json(0);
      if (url.pathname.includes("_existing_floor_upload_scaffold")) return Response.json(true);
      if (url.pathname.startsWith("/storage/v1/object")) return Response.json({ Key: "stored" });
      return undefined;
    };
    const denied = await serve(pngRequest(64, SAT));
    expect(denied.status).toBe(403);
    const oversized = await serve(pngRequest(MAX_AGENT_PLAN_BYTES + 1));
    expect(oversized.status).toBe(413);
    expect(upstream.mock.calls.some(([input]) => String(input).includes("_existing_floor_upload_scaffold"))).toBe(false);
    const response = await serve(pngRequest(MAX_AGENT_PLAN_BYTES));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ floorId: expect.any(String), pageCount: 1 });

    const base64 = Buffer.concat([Buffer.from(pngHeader), Buffer.alloc(64 * 1024)]).toString("base64");
    const args = { name: "Level 2", fileName: "plan.png", mimeType: "image/png", base64 };
    const mcp = await rpc("tools/call", { name: "walkthru_add_floor", arguments: { ...args, walkthroughId: WALK } });
    expect(mcp.status).toBe(413);
    const json = await serve(appRequest(path, "POST", args, JWT));
    expect(json.status).toBe(201);
    expect(await json.json()).toEqual({ floorId: expect.any(String), pageCount: 1 });
  });

  it("rolls back a floor scaffold after a failed object upload", async () => {
    databaseResponse = (url) => {
      if (url.pathname.endsWith("/rpc/get_walkthrough_storage_usage_bytes")) return Response.json(0);
      if (url.pathname.endsWith("/rpc/create_existing_floor_upload_scaffold")) return Response.json(true);
      if (url.pathname.endsWith("/rpc/rollback_existing_floor_upload")) return Response.json([]);
      if (url.pathname.startsWith("/storage/v1/object")) return Response.json({ message: "storage unavailable" }, { status: 503 });
      return undefined;
    };
    const response = await serve(appRequest(`/api/agent/walkthroughs/${WALK}/floors`, "POST", {
      name: "Level 1", fileName: "plan.png", mimeType: "image/png", base64: "iVBORw0KGgo=",
    }, JWT));
    expect(response.status).toBe(503);
    const scaffold = JSON.parse(String(query("rpc/create_existing_floor_upload_scaffold").init?.body));
    expect(JSON.parse(String(query("rpc/rollback_existing_floor_upload").init?.body))).toMatchObject({
      p_floor_id: scaffold.p_floor_id, p_asset_id: scaffold.p_asset_id, p_actor_id: ACTOR,
    });
    expect(upstream.mock.calls.some(([input]) => String(input).includes("finalize_existing_floor"))).toBe(false);
  });

  it("exports an owned photo and typed note from a stable shared-token download", async () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "stable");
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const plan = await pdf.save();
    const photoPath = `${ACTOR}/walkthroughs/${WALK}/nodes/${FOREIGN}/photo.jpg`;
    const planPath = `${ACTOR}/${WALK}/source/${FLOOR}/v1/plan.pdf`;
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const categorized = { id: FOREIGN, floor_id: FLOOR, node_type_id: COMPANY, page_index: 0, x_pct: 0.4, y_pct: 0.5, title: "Node 1" };
    databaseResponse = (url, init) => {
      if (url.pathname.startsWith("/storage/v1/object/sign/") && init?.method === "POST") {
        return Response.json({ signedURL: url.pathname.slice("/storage/v1".length) + "?token=test" });
      }
      if (url.pathname === "/rest/v1/floors") return Response.json([{
        id: FLOOR, name: "Floor 1", level_index: 0, active_asset_id: FLOOR,
        floor_assets: [{ id: FLOOR, kind: "source", format: "pdf", storage_path: planPath }],
      }]);
      if (url.pathname === "/rest/v1/nodes") return Response.json([categorized, { ...categorized, id: ACTOR, node_type_id: null }]);
      if (url.pathname === "/rest/v1/node_types") return Response.json([{ id: COMPANY, name: "Camera" }]);
      if (url.pathname === "/rest/v1/media_assets") return Response.json([
        { id: FOREIGN, node_id: FOREIGN, kind: "photo", captured_at_ms: 0, storage_path: photoPath },
      ]);
      if (url.pathname === "/rest/v1/notes") return Response.json([
        { id: WALK, node_id: FOREIGN, text: '{"type":"doc","content":[{"type":"text","text":"Install on north wall"}]}' },
      ]);
      if (url.pathname === "/rest/v1/annotations") return Response.json([{
        id: "mark-1", floor_id: FLOOR, page_index: 0, deleted_at: null,
        created_at: "2026-12-01T00:00:00Z",
        stroke: { color: "#112233", points: [{ xPct: 0.25, yPct: 0.5 }, { xPct: 0.5, yPct: 0.75 }] },
      }]);
      if (url.pathname.endsWith(planPath)) return new Response(new Uint8Array(plan));
      if (url.pathname.endsWith(photoPath)) return new Response(photo);
      return undefined;
    };
    const descriptor = await rpc("tools/call", { name: "walkthru_export_kvjob", arguments: { walkthroughId: WALK } }, SAT);
    const result = await descriptor.json();
    expect(JSON.parse(result.result.content[0].text)).toMatchObject({
      uncategorizedNodesLeftOut: 1,
      uncategorizedNodes: [{ id: ACTOR, floorId: FLOOR, title: "Node 1" }],
    });

    const response = await serve(appRequest(`/api/agent/walkthroughs/${WALK}/kvjob`, "GET", undefined, SAT, {
      Origin: "https://allowed.example",
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get(KVJOB_NODES_LEFT_OUT_HEADER)).toBe("1");
    expect(response.headers.get("Access-Control-Expose-Headers")).toContain(KVJOB_NODES_LEFT_OUT_HEADER);
    const zip = await JSZip.loadAsync(await response.arrayBuffer());
    const manifest = JSON.parse(await zip.file("package.json")!.async("string"));
    expect(manifest.items).toEqual([expect.objectContaining({ notes: ["Install on north wall"], mediaIds: [FOREIGN] })]);
    expect(await zip.file(`media/${FOREIGN}.jpg`)!.async("uint8array")).toEqual(photo);
    expect(manifest.annotations).toEqual([{
      kind: "markup", id: "mark-1", pageId: "P01", shape: "pen", color: "#112233",
      points: [{ x: 0.25, y: 0.5 }, { x: 0.5, y: 0.75 }], createdAt: "2026-12-01T00:00:00Z", style: { opacity: 1 },
    }]);
    expect(query("annotations").url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
    expect(query("annotations").url.searchParams.get("walkthrough_id")).toBe(`eq.${WALK}`);
    expect(query("annotations").url.searchParams.get("deleted_at")).toBe("is.null");
    expect(query("notes").url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
  });

  it("keeps stable authenticated download links free of credentials", async () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "stable");
    const response = await rpc("tools/call", { name: "walkthru_export_kvjob", arguments: { walkthroughId: WALK } });
    const body = await response.json();
    expect(body).toHaveProperty("result.content");
    expect(JSON.parse(body.result.content[0].text)).toEqual({
      downloadUrl: `${ORIGIN}/api/agent/walkthroughs/${WALK}/kvjob`, fileName: "Office.kvjob", uncategorizedNodesLeftOut: 0, uncategorizedNodes: [],
    });
    const download = await serve(appRequest(`/api/agent/walkthroughs/${WALK}/kvjob`));
    expect(download.status).toBe(401);
  });
  it("caps preflight details while counting omitted nodes across pages", async () => {
    const nodes = Array.from({ length: 203 }, (_, index) => ({
      id: String(index).padStart(3, "0"), floor_id: FLOOR, title: `Node ${index}`, node_type_id: null,
    }));
    databaseResponse = (url) => {
      if (!url.pathname.endsWith("/nodes")) return undefined;
      expect(url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
      const offset = Number(url.searchParams.get("offset"));
      return Response.json(nodes.slice(offset, offset + Number(url.searchParams.get("limit"))));
    };
    const value = await toolValue(await callTool("walkthru_export_kvjob", { walkthroughId: WALK }));
    expect(value.uncategorizedNodesLeftOut).toBe(203);
    expect(value.uncategorizedNodes).toHaveLength(100);
    expect(value.uncategorizedNodes[99]).toEqual({ id: "099", floorId: FLOOR, title: "Node 99" });
  });

  const recordingArgs = { walkthroughId: WALK, recordingId: FLOOR };
  const uploadArgs = {
    walkthroughId: WALK, nodeId: FLOOR, durationMs: 250, mimeType: "audio/wav",
    base64: Buffer.from("RIFFxxxxWAVE").toString("base64"),
  };

  async function callTool(name: string, args: unknown, token = SAT) {
    return rpc("tools/call", { name, arguments: args }, token);
  }

  async function toolValue(response: Response) {
    const body = await response.json();
    expect(body.result.isError, body.result.content[0].text).toBeUndefined();
    return JSON.parse(body.result.content[0].text);
  }

  it("reads owned recordings, transcript segments and structured meeting output with a read token", async () => {
    const path = `${ACTOR}/walkthroughs/${WALK}/transcripts/cleaned.txt`;
    databaseResponse = (url, init) => {
      if (url.pathname.startsWith("/storage/v1/object/sign/") && init?.method === "POST") {
        return Response.json({ signedURL: url.pathname.slice("/storage/v1".length) + "?token=test" });
      }
      if (url.pathname.endsWith(path)) return new Response("Review the quote.");
      const table = url.pathname.split("/").at(-1);
      const rows: Record<string, unknown[]> = {
        audio_recordings: [{ id: FLOOR, duration_ms: 250, created_at: "2026-12-01" }],
        ai_jobs: [{ id: COMPANY, status: "succeeded", source_id: FLOOR }],
        audio_ranges: [{ node_id: FOREIGN }],
        transcripts: [{ id: FOREIGN, kind: "cleaned", storage_path: path }],
        transcript_cues: [{ start_ms: 0, end_ms: 250, text: "Review the quote." }],
        transcript_insights: [{ summary: "Quote review", next_steps: ["Review the quote"] }],
        action_items: [{ id: COMPANY, title: "Review the quote", status: "open" }],
      };
      if (!table || !rows[table]) return undefined;
      expect(url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
      expect(url.searchParams.get("walkthrough_id")).toBe(`eq.${WALK}`);
      return Response.json(rows[table]);
    };
    expect(await toolValue(await callTool("walkthru_list_recordings", { walkthroughId: WALK }))).toMatchObject({
      items: [{ id: FLOOR, duration_ms: 250, created_at: "2026-12-01", transcriptionStatus: "succeeded", nodeIds: [FOREIGN] }],
      nextOffset: null,
    });
    expect(await toolValue(await callTool("walkthru_get_transcript_and_actions", recordingArgs))).toMatchObject({
      transcriptionStatus: "succeeded",
      transcript: { text: "Review the quote.", segments: [{ startMs: 0, endMs: 250, text: "Review the quote." }] },
      meetingIntelligence: { summary: "Quote review", nextSteps: ["Review the quote"] },
      actionItems: [{ title: "Review the quote", status: "open" }],
    });
  });

  it.each([
    ["walkthru_upload_recording", uploadArgs],
    ["walkthru_start_transcription", recordingArgs],
  ])("rejects read-only tokens for %s on both agent routes", async (name, args) => {
    const mcp = await callTool(name, args);
    expect(mcp.status).toBe(403);
    expect(await mcp.json()).toMatchObject({ error: { data: { error: "insufficient_scope", scope: "write" } } });
    const web = await serve(appRequest("/api/agent/tools", "POST", { name, arguments: args }, SAT));
    expect(web.status).toBe(403);
    expect(await web.json()).toMatchObject({ code: "insufficient_scope" });
    expect(upstream.mock.calls.some(([input]) => String(input).includes("/rest/v1/walkthroughs"))).toBe(false);
  });

  it.each([
    ["walkthru_list_recordings", { walkthroughId: WALK }],
    ["walkthru_get_transcript_and_actions", recordingArgs],
    ["walkthru_upload_recording", uploadArgs],
    ["walkthru_start_transcription", recordingArgs],
  ])("denies foreign walkthroughs for %s even with a write token", async (name, args) => {
    link!.scopes = ["read", "write"];
    databaseResponse = (url) => {
      if (!url.pathname.endsWith("/walkthroughs")) return undefined;
      expect(url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
      return Response.json([]);
    };
    const response = await callTool(name, args);
    expect(await response.json()).toMatchObject({ result: { isError: true, content: [{ text: "Walkthrough not found." }] } });
    expect(upstream.mock.calls.some(([input]) => /audio_recordings|storage\/v1|ai_jobs/.test(String(input)))).toBe(false);
  });

  it("validates audio bytes, uses the audio upload pipeline and links an owned node", async () => {
    link!.scopes = ["read", "write"];
    const authorize = vi.spyOn(audioAuthorization, "authorizeMobileAudioUpload").mockResolvedValue({
      ok: true, storagePath: "staging", uploadRequired: true, uploadToken: "test", signedUploadUrl: "https://database.example", reservationExpiresAt: null,
    });
    const finalize = vi.spyOn(audioFinalization, "finalizeMobileAudioUpload").mockResolvedValue({
      ok: true, idempotent: false, storagePath: "final", sizeBytes: 12, mimeType: "audio/wav", authorizationMode: "reserved",
    });
    databaseResponse = (url, init) => {
      if (url.pathname.endsWith("/nodes")) return Response.json([{ id: FLOOR }]);
      if (url.pathname.includes("/storage/v1/object/upload/sign/")) return Response.json({ Key: "staging" });
      if (url.pathname.endsWith("/audio_ranges") && init?.method === "POST") return new Response(null, { status: 201 });
      return undefined;
    };
    const invalid = await callTool("walkthru_upload_recording", { ...uploadArgs, base64: "dGV4dA==" });
    expect(await invalid.json()).toMatchObject({ result: { isError: true } });
    expect(authorize).not.toHaveBeenCalled();
    // Exercise the larger upload envelope with valid WAV magic bytes.
    const base64 = Buffer.concat([Buffer.from("RIFFxxxxWAVE"), Buffer.alloc(65_536)]).toString("base64");
    const result = await toolValue(await callTool("walkthru_upload_recording", { ...uploadArgs, base64 }));
    expect(result).toEqual({ recordingId: expect.any(String), nodeId: FLOOR });
    expect(authorize).toHaveBeenCalledWith(expect.objectContaining({ userId: ACTOR, recordingId: result.recordingId }), expect.anything());
    expect(finalize).toHaveBeenCalledWith(expect.objectContaining({ userId: ACTOR }), expect.anything());
    expect(query("nodes").url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
    expect(JSON.parse(String(query("audio_ranges").init?.body))).toMatchObject({ owner_id: ACTOR, recording_id: result.recordingId, node_id: FLOOR });
  });

  it("returns the transcription job on repeat and rejects a foreign recording in an owned walkthrough", async () => {
    link!.scopes = ["read", "write"];
    const rejected = await callTool("walkthru_start_transcription", recordingArgs);
    expect(await rejected.json()).toMatchObject({ result: { isError: true, content: [{ text: "Recording not found." }] } });
    expect(query("audio_recordings").url.searchParams.get("owner_id")).toBe(`eq.${ACTOR}`);
    const run = vi.spyOn(transcription, "transcribeAuthorizedRecording").mockResolvedValue({
      ok: false, reason: "Transcription is already in progress.", aiJobStatus: "running", aiJobId: COMPANY,
    });
    expect(await toolValue(await callTool("walkthru_start_transcription", recordingArgs))).toEqual({ jobId: COMPANY, status: "running" });
    expect(run).toHaveBeenCalledWith(recordingArgs, expect.objectContaining({ id: ACTOR }), expect.anything(), expect.objectContaining({ walkthroughId: WALK }), true);
  });

  it("rate limits valid tokens and unauthenticated IPs and lets the window expire", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 10));
    const ping = (token?: string, ip = "192.0.2.9") => serve(appRequest("/api/mcp", "POST", {
      jsonrpc: "2.0", id: 7, method: "ping",
    }, token, { "CF-Connecting-IP": ip }));
    const token = `sat_${"b".repeat(64)}`;
    for (let i = 0; i < 120; i++) expect((await ping(token)).status).toBe(200);
    const tokenLimit = await ping(token, "192.0.2.10");
    expect(tokenLimit.status).toBe(429);
    expect(tokenLimit.headers.get("Retry-After")).toBe("60");
    expect((await ping(JWT)).status).toBe(200);
    for (let i = 0; i < 60; i++) expect((await ping()).status).toBe(401);
    expect((await ping("bogus")).status).toBe(429);
    expect((await ping(undefined, "192.0.2.10")).status).toBe(401);
    clock.mockReturnValue(Date.UTC(2026, 11, 10) + 60_000);
    expect((await ping(token)).status).toBe(200);
  });

});

describe("privileged package storage access", () => {
  it("requires the owner's exact walk prefix and rejects encoded traversal", () => {
    const prefix = `${ACTOR}/${WALK}/`;
    expect(isOwnedPackageStoragePath(prefix + "source/asset/v1/Level%201.pdf", ACTOR, WALK)).toBe(true);
    const mediaPrefix = `${ACTOR}/walkthroughs/${WALK}/`;
    expect(isOwnedPackageStoragePath(mediaPrefix + `nodes/${FLOOR}/photo.jpg`, ACTOR, WALK)).toBe(true);
    for (const path of [
      mediaPrefix + "%2e%2e/secret.pdf", mediaPrefix + "folder%2fsecret.pdf",
      `${ACTOR}/walkthroughs/${FOREIGN}/nodes/photo.jpg`,
      prefix + "%2e%2e/secret.pdf", prefix + "folder%2fsecret.pdf", prefix + "folder/%5Csecret.pdf",
      `${FOREIGN}/${WALK}/file.pdf`, `${ACTOR}/${FOREIGN}/file.pdf`,
    ]) {
      expect(isOwnedPackageStoragePath(path, ACTOR, WALK)).toBe(false);
    }
  });

});
