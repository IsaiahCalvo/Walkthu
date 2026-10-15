import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/utils/supabase/server";
import { signInWithAgentId } from "./agentid-action";
import { GET } from "./callback/route";
const oauth = vi.fn();
const exchange = vi.fn();
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/env", () => ({ getPublicSupabaseEnv: () => ({ url: "https://project.supabase.co" }) }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));

describe("AgentID PKCE sign-in", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.resetAllMocks(); vi.unstubAllEnvs();
    vi.stubEnv("AGENTID_ENABLED", "true"); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.test");
    vi.mocked(createClient).mockResolvedValue({ auth: { signInWithOAuth: oauth, exchangeCodeForSession: exchange } } as unknown as Awaited<ReturnType<typeof createClient>>);
  });
  it("never starts OAuth when disabled", async () => {
    vi.stubEnv("AGENTID_ENABLED", "false");
    await expect(signInWithAgentId()).rejects.toThrow("not%20configured");
    expect(oauth).not.toHaveBeenCalled();
    expect((await GET(new Request("https://evil.test/auth/callback?code=test"))).status).toBe(503);
    expect(exchange).not.toHaveBeenCalled();
  });
  it("selects the custom OIDC provider with minimal scopes and a canonical callback", async () => {
    oauth.mockResolvedValue({ data: { url: "https://project.supabase.co/auth/v1/authorize?provider=custom%3Aagentid" }, error: null });
    await expect(signInWithAgentId()).rejects.toThrow("REDIRECT:https://project.supabase.co/auth/v1/authorize");
    expect(oauth).toHaveBeenCalledWith({ provider: "custom:agentid", options: { scopes: "openid email profile", redirectTo: "https://app.test/auth/callback", skipBrowserRedirect: true } });
  });
  it("does not reflect provider errors or follow external authorization URLs", async () => {
    oauth.mockResolvedValue({ data: { url: "https://evil.test" }, error: null });
    await expect(signInWithAgentId()).rejects.toThrow("unavailable");
  });
  it("exchanges a code using the verifier-cookie client and ignores hostile redirect inputs", async () => {
    exchange.mockResolvedValue({ error: null });
    const result = await GET(new Request("https://evil.test/auth/callback?code=official-code&next=https://evil.test", { headers: { "x-forwarded-host": "evil.test" } }));
    expect(exchange).toHaveBeenCalledWith("official-code");
    expect(result.headers.get("location")).toBe("https://app.test/");
  });
  it("does not exchange provider errors and never reports failed exchange as success", async () => {
    const providerError = await GET(new Request("https://app.test/auth/callback?code=test&error=secret-error"));
    expect(exchange).not.toHaveBeenCalled();
    expect(providerError.headers.get("location")).not.toContain("secret-error");
    exchange.mockResolvedValue({ error: { message: "sensitive" } });
    const result = await GET(new Request("https://app.test/auth/callback?code=test"));
    expect(result.headers.get("location")).toBe("https://app.test/auth?error=AgentID%20sign-in%20failed");
  });
});
