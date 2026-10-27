import { describe, expect, it, vi } from "vitest";
import { publicToolCatalog } from "@/lib/agents/catalog";
import { GET } from "./route";
vi.mock("@/lib/agents/agentid-config", () => ({ agentIdOrigin: () => null }));

describe("agent access guide", () => {
  it("publishes the current tool catalog without caching stale capabilities", async () => {
    const response = await GET();
    const text = await response.text();
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    for (const tool of publicToolCatalog()) expect(text).toContain(`- ${tool.name}: ${tool.description}`);
  });
  it("does not advertise disabled login or unimplemented delegated grants", async () => {
    const text = await (await GET()).text();
    expect(text).toContain("AgentID sign-in is not enabled");
    expect(text).toContain("not an implementation of the WorkOS Auth.md credential protocol");
    expect(text).toContain("No identity registration, ID-JAG exchange, autonomous bearer tokens");
  });
  it("states the semantic Notes read contract and browser-only editing boundary", async () => {
    const text = await (await GET()).text();
    expect(text).toContain("Notes reads return semantic text and canvas block/shape counts");
    expect(text).toContain("Raw document updates, legacy document payloads and media URLs are excluded");
    expect(text).toContain("Semantic text includes formatted paragraphs, lists and table cells; presentation attributes are omitted");
    expect(text).toContain("Notes text, canvas shapes, tables, media uploads and deletion stay in the browser UI");
    expect(text).toContain("formatting and tool-mode changes are also browser-only");
    expect(text).toContain("Text alignment, checklist edits, continuous-sheet focus/reveal, pan/zoom, toolbar controls and Notes help stay in the browser UI");
    expect(text).toContain("Readonly Notes views disable editing commands, including alignment");
    expect(text).toContain("Camera-following formatting, list toggle-off, creation-tool cancellation and combined idle pan/object selection are browser-only controls");
    expect(publicToolCatalog()).toHaveLength(5);
    expect(text).not.toContain("- notes_align:");
  });
});
