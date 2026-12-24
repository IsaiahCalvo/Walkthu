import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleServerRequest } from "@/server/api-router";
import { openShareLink, sharePassCookieName } from "./share-link-password-server";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));

const PASS = "ab".repeat(32);
const URL_ = "https://walkthru.kalvoe.com/api/shared/tok_1/password";
const ask = async (init: RequestInit = {}) => (await handleServerRequest(new Request(URL_, init)))!;
const send = (password: unknown, headers: Record<string, string> = {}) =>
  ask({ method: "POST", headers: { "sec-fetch-site": "same-origin", ...headers }, body: JSON.stringify({ password }) });

beforeEach(() => rpc.mockReset());

describe("the password on a view link", () => {
  it("hands back this link's own proof, and only a real one", async () => {
    rpc.mockResolvedValue({ data: { status: "ok", pass: PASS }, error: null });
    await openShareLink("tok_1", { cookieHeader: `a=1; ${sharePassCookieName("tok_1")}=${PASS}` });
    await openShareLink("tok_1", { cookieHeader: `${sharePassCookieName("tok_2")}=${PASS}` });
    await openShareLink("tok_1", { cookieHeader: `${sharePassCookieName("tok_1")}=x` });
    expect(rpc.mock.calls.map(([, args]) => args.p_pass)).toEqual([PASS, null, null]);
  });

  it("opens as before when the database has no passwords yet, and never when it can't say", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    expect((await openShareLink("tok_1", {})).status).toBe("ok");
    rpc.mockResolvedValueOnce({ data: null, error: { code: "57014" } });
    expect((await openShareLink("tok_1", {})).status).toBe("unknown");
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect((await openShareLink("tok_1", {})).status).toBe("unknown");
  });

  it("says whether the link asks for one", async () => {
    rpc.mockResolvedValue({ data: { status: "password" }, error: null });
    expect(await (await ask()).json()).toEqual({ status: "password" });
    rpc.mockResolvedValue({ data: null, error: { code: "57014" } });
    expect((await ask()).status).toBe(503);
  });

  it("keeps the proof of the right password where the page can't read it", async () => {
    rpc.mockResolvedValue({ data: { status: "ok", pass: PASS }, error: null });
    const response = await send("open sesame", { "x-forwarded-for": "203.0.113.9, 10.0.0.1" });
    expect(await response.json()).toEqual({ status: "ok" });
    expect(rpc).toHaveBeenCalledWith("open_share_link", { p_token: "tok_1", p_password: "open sesame", p_pass: null, p_visitor: "203.0.113.9" });
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toContain(`${sharePassCookieName("tok_1")}=${PASS}; Path=/api;`);
    expect(cookie).toMatch(/HttpOnly; SameSite=Lax; Secure$/);
  });

  it.each(["wrong", "locked"])("sets no cookie when the answer is %s", async (status) => {
    rpc.mockResolvedValue({ data: { status }, error: null });
    const response = await send("nope");
    expect(await response.json()).toEqual({ status });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("takes a password from Walkthru's own page only", async () => {
    expect((await send("open sesame", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(await (await send("x".repeat(129))).json()).toEqual({ status: "wrong" });
    expect(await (await send(7)).json()).toEqual({ status: "wrong" });
    expect(rpc).not.toHaveBeenCalled();
  });
});
