// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerWebMcp } from "./webmcp";

type Context = NonNullable<NonNullable<Parameters<typeof registerWebMcp>[0]>["modelContext"]>;

function context() {
  return { registerTool: vi.fn<Context["registerTool"]>(), unregisterTool: vi.fn() };
}

function mountWith(navigatorContext: Context, documentContext: Context, fetchImpl = vi.fn<typeof fetch>()) {
  return registerWebMcp(
    Object.assign(Object.create(navigator), { modelContext: navigatorContext }),
    Object.assign(Object.create(document), { modelContext: documentContext }),
    fetchImpl,
  );
}

afterEach(() => localStorage.removeItem("walkthru.webmcp"));

describe("browser WebMCP", () => {
  it("registers both surfaces, executes with the active session, and cleans up", async () => {
    const modern = context();
    const legacy = context();
    const result = { content: [{ type: "text", text: "result" }] };
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(result));
    const cleanup = mountWith(modern, legacy, fetchImpl);
    expect(modern.registerTool).toHaveBeenCalledTimes(18);
    expect(legacy.registerTool).toHaveBeenCalledTimes(18);
    for (const name of ["walkthru_add_floor", "walkthru_upsert_node_note"]) {
      for (const surface of [modern, legacy]) {
        expect(surface.registerTool).toHaveBeenCalledWith(
          expect.objectContaining({ name, annotations: expect.objectContaining({ readOnlyHint: false }) }),
          expect.any(Object),
        );
      }
    }

    const registered = modern.registerTool.mock.calls.find(([tool]) => tool.name === "walkthru_whoami");
    if (!registered) throw new Error("Missing whoami");
    expect(registered[0].annotations.readOnlyHint).toBe(true);
    expect(await registered[0].execute({})).toEqual(result);
    expect(fetchImpl).toHaveBeenCalledWith("/api/agent/tools", expect.objectContaining({
      method: "POST", credentials: "same-origin",
      body: '{"name":"walkthru_whoami","arguments":{}}',
      headers: { "Content-Type": "application/json", "X-Walkthru-WebMCP": "1" },
    }));
    cleanup?.();
    expect(registered[1]?.signal.aborted).toBe(true);
    expect(modern.unregisterTool).toHaveBeenCalledTimes(18);
    expect(legacy.unregisterTool).toHaveBeenCalledTimes(18);
  });

  it("deduplicates a shared context and honors the opt-out before and after registration", async () => {
    const alias = context();
    const fetchImpl = vi.fn<typeof fetch>();
    localStorage.setItem("walkthru.webmcp", "off");
    expect(mountWith(alias, alias, fetchImpl)).toBeUndefined();
    expect(alias.registerTool).not.toHaveBeenCalled();
    localStorage.removeItem("walkthru.webmcp");
    const cleanup = mountWith(alias, alias, fetchImpl);
    expect(alias.registerTool).toHaveBeenCalledTimes(18);
    localStorage.setItem("walkthru.webmcp", "off");
    expect(await alias.registerTool.mock.calls[0][0].execute({})).toMatchObject({ isError: true });
    expect(fetchImpl).not.toHaveBeenCalled();
    cleanup?.();
  });
});
