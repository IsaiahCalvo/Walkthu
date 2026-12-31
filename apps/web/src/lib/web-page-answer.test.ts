// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { takeNoWebPageForAnAnswer } from "./web-page-answer";

const page = (status: number) => new Response("<h1>Blocked</h1>", { status, headers: { "content-type": "text/html; charset=utf-8" } });
const guard = (answer: Response) => {
  const win = { fetch: vi.fn(async () => answer) } as unknown as Window & typeof globalThis;
  takeNoWebPageForAnAnswer(win);
  return win.fetch;
};

describe("a company's web filter that answers in the server's place", () => {
  it.each([200, 403, 404])("counts as no answer (%i)", async (status) => {
    await expect(guard(page(status))("/api/_page-data/bootstrap")).rejects.toThrow(TypeError);
    await expect(guard(page(status))(new URL("/api/x", window.location.href))).rejects.toThrow(TypeError);
  });

  it("leaves the server's own answers, its host's trouble, and every other address", async () => {
    const own = Response.json({ error: "Not found." }, { status: 404 });
    expect(await guard(own)("/api/walkthroughs/w")).toBe(own);
    const trouble = page(503);
    expect(await guard(trouble)("/api/_page-data/bootstrap")).toBe(trouble);
    const help = page(200);
    expect(await guard(help)("/desktop-app.html")).toBe(help);
    expect(await guard(help)("https://elsewhere.example/api/x")).toBe(help);
  });
});
