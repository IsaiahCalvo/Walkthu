import { describe, expect, it, vi } from "vitest";
import { publicToolCatalog, validateToolInput } from "./catalog";
import { agentIdOrigin, isSupabaseAuthorizeUrl } from "./agentid-config";
import { registerBrowserTools } from "./browser";

const id = "00000000-0000-4000-8000-000000000011";
describe("agent tool input boundaries", () => {
  it("rejects unknown tools, extra arguments and route injection", () => {
    expect(validateToolInput("delete_everything", {})).toBe(false);
    expect(validateToolInput("walkthrough_home", { redirect: "https://evil.test" })).toBe(false);
    expect(validateToolInput("walkthrough_open", { id: "../auth" })).toBe(false);
    expect(validateToolInput("walkthrough_read", { id })).toBe(true);
    expect(validateToolInput("template_list", [])).toBe(false);
    expect(validateToolInput("template_list", { toString: "inherited property" })).toBe(false);
  });
  it("bounds pagination and requires a complete valid cursor", () => {
    for (const limit of [0, 51, 1.5, "5"]) expect(validateToolInput("walkthrough_list", { limit })).toBe(false);
    expect(validateToolInput("walkthrough_list", { beforeId: id })).toBe(false);
    expect(validateToolInput("walkthrough_list", { beforeUpdatedAt: "2026-10-09T00:00:00Z" })).toBe(false);
    for (const beforeUpdatedAt of ["invalid", "2026-10-09T00:00:00", "2026-02-31T00:00:00Z", "2026-10-09T24:00:00Z"]) {
      expect(validateToolInput("walkthrough_list", { beforeId: id, beforeUpdatedAt })).toBe(false);
    }
    expect(validateToolInput("walkthrough_list", { limit: 10, beforeId: id, beforeUpdatedAt: "2026-10-09T00:00:00Z" })).toBe(true);
    expect(validateToolInput("walkthrough_list", { beforeId: id, beforeUpdatedAt: "2024-02-29T12:00:00.123456+02:00" })).toBe(true);
  });
});
describe("catalog schema enforcement", () => {
  it("requires declared fields and rejects values of the wrong type", () => {
    for (const name of ["walkthrough_read", "walkthrough_open"]) {
      for (const input of [{}, { id: null }, { id: 5 }, { id, redirect: "/" }]) {
        expect(validateToolInput(name, input)).toBe(false);
      }
      expect(validateToolInput(name, { id })).toBe(true);
    }
    expect(validateToolInput("walkthrough_list", { beforeId: id, beforeUpdatedAt: 1 })).toBe(false);
  });
});
describe("AgentID configuration", () => {
  it("fails closed until explicitly configured with a trusted canonical origin", () => {
    expect(agentIdOrigin({ NEXT_PUBLIC_APP_URL: "https://app.test" })).toBeNull();
    for (const url of ["http://app.test", "https://user:pass@app.test", "https://app.test/evil", "https://app.test?next=evil"]) {
      expect(agentIdOrigin({ AGENTID_ENABLED: "true", NEXT_PUBLIC_APP_URL: url })).toBeNull();
    }
    expect(agentIdOrigin({ AGENTID_ENABLED: "true", NEXT_PUBLIC_APP_URL: "https://app.test" })).toBe("https://app.test");
    expect(agentIdOrigin({ AGENTID_ENABLED: "true", NEXT_PUBLIC_APP_URL: "http://localhost:3000" })).toBe("http://localhost:3000");
  });
  it("rejects external or unexpected OAuth authorization destinations", () => {
    expect(isSupabaseAuthorizeUrl("https://evil.test/auth/v1/authorize", "https://project.supabase.co")).toBe(false);
    expect(isSupabaseAuthorizeUrl("https://project.supabase.co/evil", "https://project.supabase.co")).toBe(false);
    expect(isSupabaseAuthorizeUrl("https://project.supabase.co/auth/v1/authorize?provider=custom%3Aagentid", "https://project.supabase.co")).toBe(true);
  });
});
describe("native WebMCP lifecycle", () => {
  async function setup(request: typeof fetch) {
    const tools: WebMCP.ModelContextTool[] = [];
    const controller = new AbortController();
    const context = { registerTool: vi.fn(async (tool, options) => { tools.push(tool); expect(options.signal).toBe(controller.signal); }) } as unknown as WebMCP.ModelContext;
    const navigate = vi.fn();
    await registerBrowserTools(context, controller.signal, navigate, request);
    return { tools, controller, navigate };
  }
  it("registers the complete catalog and checks server access before navigating", async () => {
    const request = vi.fn(async () => Response.json({ opened: id }));
    const { tools, navigate } = await setup(request);
    expect(tools.map(({ name, inputSchema, annotations }) => ({ name, inputSchema, annotations }))).toEqual(
      publicToolCatalog().map(({ name, inputSchema, annotations }) => ({ name, inputSchema, annotations })),
    );
    await tools.find((tool) => tool.name === "walkthrough_open")!.execute({ id }, { signal: new AbortController().signal });
    expect(request).toHaveBeenCalledWith("/api/agents/tools", expect.objectContaining({ credentials: "same-origin", redirect: "error" }));
    expect(navigate).toHaveBeenCalledWith(`/walkthroughs/${id}`);
  });
  it("does not navigate when cancelled during a pending server check", async () => {
    let finish!: (response: Response) => void;
    const { tools, controller, navigate } = await setup(vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; })));
    const execution = tools.find((entry) => entry.name === "walkthrough_open")!.execute({ id }, { signal: new AbortController().signal });
    controller.abort();
    finish(Response.json({ opened: id }));
    await expect(execution).rejects.toThrow("Cancelled");
    expect(navigate).not.toHaveBeenCalled();
  });
  it("never navigates after authorization failure or cancellation", async () => {
    const { tools, navigate, controller } = await setup(vi.fn(async () => new Response(null, { status: 401 })));
    const tool = tools.find((entry) => entry.name === "walkthrough_open")!;
    await expect(tool.execute({ id }, { signal: new AbortController().signal })).rejects.toThrow("Sign in");
    expect(navigate).not.toHaveBeenCalled();
    controller.abort();
    await expect(tool.execute({ id }, { signal: new AbortController().signal })).rejects.toThrow("Cancelled");
  });
  it.each(publicToolCatalog())("rejects invalid arguments and cancellation before issuing $name", async ({ name }) => {
    const request = vi.fn(async () => Response.json({}));
    const { tools, navigate, controller } = await setup(request);
    const tool = tools.find((entry) => entry.name === name)!;
    await expect(tool.execute({ id, unexpected: true }, { signal: new AbortController().signal })).rejects.toThrow("Invalid tool arguments");
    controller.abort();
    await expect(tool.execute(name === "walkthrough_read" || name === "walkthrough_open" ? { id } : {}, { signal: new AbortController().signal })).rejects.toThrow("Cancelled");
    expect(request).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
  it("withholds Notes results when the execution signal is cancelled during a read", async () => {
    let finish!: (response: Response) => void;
    const request = vi.fn<typeof fetch>(() => new Promise<Response>((resolve) => { finish = resolve; }));
    const { tools, navigate } = await setup(request);
    const executionController = new AbortController();
    const execution = tools.find((entry) => entry.name === "walkthrough_read")!.execute({ id }, { signal: executionController.signal });
    executionController.abort();
    expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
    finish(Response.json({ notes: [{ text: "Cancelled private Notes" }] }));
    await expect(execution).rejects.toThrow("Cancelled");
    expect(navigate).not.toHaveBeenCalled();
  });
});
