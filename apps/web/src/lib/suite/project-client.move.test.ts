import { afterEach, describe, expect, it, vi } from "vitest";
import { moveProjectWalk } from "./project-client";

afterEach(() => vi.unstubAllGlobals());

describe("moveProjectWalk (KAL-931 D5)", () => {
  it("returns the projects it left and the error when it stops partway", async () => {
    const bodies: Array<Record<string, string>> = [];
    vi.stubGlobal("fetch", vi.fn(async (_path: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      if (body.op === "unlink" && body.projectId === "p2") return new Response(null, { status: 403 });
      return new Response(null, { status: 204 });
    }));
    const result = await moveProjectWalk("p-new", "w", ["p1", "p2", "p3"]);
    expect(result.left).toEqual(["p1"]);
    expect(result.error).toBeInstanceOf(Error);
    expect(bodies.map(({ op, projectId }) => `${op}:${projectId}`)).toEqual(["link:p-new", "unlink:p1", "unlink:p2"]);
  });

  it("throws when it can't join, having changed nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 403 })));
    await expect(moveProjectWalk("p-new", "w", ["p1"])).rejects.toThrow();
  });
});
