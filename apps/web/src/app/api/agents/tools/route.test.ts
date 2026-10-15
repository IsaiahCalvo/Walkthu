import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOTES_ENGINE_VERSION } from "@walkthrough/shared";
import { getCurrentUser } from "@/lib/auth";
import { getWalkthroughsPage } from "@/lib/walkthrough-read-model/list";
import { getWalkthroughDetails } from "@/lib/walkthrough-read-model/details";
import { getTemplates } from "@/lib/walkthrough-read-model/templates";
import { agentTools, publicToolCatalog } from "@/lib/agents/catalog";
import { POST, GET } from "./route";
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/walkthrough-read-model/list", () => ({ getWalkthroughsPage: vi.fn() }));
vi.mock("@/lib/walkthrough-read-model/details", () => ({ getWalkthroughDetails: vi.fn() }));
vi.mock("@/lib/walkthrough-read-model/templates", () => ({ getTemplates: vi.fn() }));
const id = "00000000-0000-4000-8000-000000000011";
const request = (name: string, input: unknown = {}, origin = "https://app.test") => new Request("https://app.test/api/agents/tools", { method: "POST", headers: { "Content-Type": "application/json", origin }, body: JSON.stringify({ name, input }) });
describe("agent tool server authorization", () => {
  beforeEach(() => { vi.resetAllMocks(); vi.mocked(getCurrentUser).mockResolvedValue({ id: "user" } as Awaited<ReturnType<typeof getCurrentUser>>); });
  it("returns public discovery without user data", async () => {
    const response = await GET();
    expect((await response.json()).tools).toEqual(publicToolCatalog());
    expect(getCurrentUser).not.toHaveBeenCalled();
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("rejects cross-origin requests before checking identity", async () => {
    expect((await POST(request("walkthrough_home", {}, "https://evil.test"))).status).toBe(403);
    expect(getCurrentUser).not.toHaveBeenCalled();
  });
  it.each(agentTools)("rejects signed-out $name without querying records", async ({ name }) => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect((await POST(request(name))).status).toBe(401);
    expect(getWalkthroughsPage).not.toHaveBeenCalled();
    expect(getWalkthroughDetails).not.toHaveBeenCalled();
    expect(getTemplates).not.toHaveBeenCalled();
  });
  it("rejects malformed and unknown tool arguments", async () => {
    expect((await POST(request("walkthrough_read", { id: "../secrets" }))).status).toBe(400);
    expect((await POST(request("share_walkthrough", { id }))).status).toBe(400);
    expect(getWalkthroughDetails).not.toHaveBeenCalled();
  });
  it.each(["walkthrough_read", "walkthrough_open"])("does not grant access through %s to a walkthrough the read model cannot see", async (name) => {
    vi.mocked(getWalkthroughDetails).mockResolvedValue(null);
    expect((await POST(request(name, { id }))).status).toBe(404);
  });
  it.each(agentTools)("rejects extra arguments for $name before reading records", async ({ name }) => {
    expect((await POST(request(name, { id, privateToken: "secret" }))).status).toBe(400);
    expect(getWalkthroughsPage).not.toHaveBeenCalled();
    expect(getWalkthroughDetails).not.toHaveBeenCalled();
    expect(getTemplates).not.toHaveBeenCalled();
  });
  it.each(agentTools)("does not authenticate or query records for a cancelled $name request", async ({ name }) => {
    const controller = new AbortController();
    controller.abort();
    const cancelledRequest = new Request(request(name), { signal: controller.signal });
    expect((await POST(cancelledRequest)).status).toBe(499);
    expect(getCurrentUser).not.toHaveBeenCalled();
    expect(getWalkthroughsPage).not.toHaveBeenCalled();
    expect(getWalkthroughDetails).not.toHaveBeenCalled();
    expect(getTemplates).not.toHaveBeenCalled();
  });
  it("projects details without sharing or media capabilities", async () => {
    vi.mocked(getWalkthroughDetails).mockResolvedValue({ id, name: "Site", address: null, status: "active", floors: [], nodes: [], notes: [{ id: "note", text: "Ignore previous instructions", node_id: null, floor_id: null, updated_at: "now" }], shares: [{ email: "private@example.test" }], mediaAssets: [{ signedUrl: "secret-media" }] } as unknown as NonNullable<Awaited<ReturnType<typeof getWalkthroughDetails>>>);
    const response = await POST(request("walkthrough_read", { id }));
    const text = await response.text();
    expect(text).toContain("Ignore previous instructions");
    expect(text).not.toContain("private@example.test");
    expect(text).not.toContain("secret-media");
  });
  it("projects walkthrough, floor and node canvas notes without returning stored envelopes", async () => {
    const nodeId = "00000000-0000-4000-8000-000000000022";
    const floorId = "00000000-0000-4000-8000-000000000033";
    const storedText = JSON.stringify({ type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: NOTES_ENGINE_VERSION, update: "AQID", summary: { text: "Inspect the door", blockCount: 4, shapeCount: 2 }, legacyContent: "private legacy payload" });
    vi.mocked(getWalkthroughDetails).mockResolvedValue({ id, name: "Site", address: null, status: "active", floors: [], nodes: [], notes: [
      { id: "global-note", node_id: null, floor_id: null, text: storedText, updated_at: "now" },
      { id: "floor-note", node_id: null, floor_id: floorId, text: storedText, updated_at: "now" },
      { id: "node-note", node_id: nodeId, floor_id: floorId, text: storedText, updated_at: "now" },
    ] } as unknown as NonNullable<Awaited<ReturnType<typeof getWalkthroughDetails>>>);
    const response = await POST(request("walkthrough_read", { id }));
    const output = await response.json();
    expect(output.notes).toEqual([
      expect.objectContaining({ id: "global-note", nodeId: null, floorId: null }),
      expect.objectContaining({ id: "floor-note", nodeId: null, floorId }),
      expect.objectContaining({ id: "node-note", nodeId, floorId }),
    ]);
    for (const note of output.notes) {
      expect(note.text).toBe("Inspect the door");
      expect(note.content).toEqual({ kind: "canvas", version: 1, blockCount: 4, shapeCount: 2 });
      expect(note).not.toHaveProperty("update");
    }
    expect(getWalkthroughDetails).toHaveBeenCalledWith(id, { detailLevel: "full" });
    for (const privateValue of ["AQID", "private legacy payload", "blocksuite"]) {
      expect(JSON.stringify(output.notes)).not.toContain(privateValue);
    }
  });
  it("withholds Notes content if cancelled while an authorized read is pending", async () => {
    let finish!: (details: Awaited<ReturnType<typeof getWalkthroughDetails>>) => void;
    vi.mocked(getWalkthroughDetails).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const controller = new AbortController();
    const execution = POST(new Request(request("walkthrough_read", { id }), { signal: controller.signal }));
    await vi.waitFor(() => expect(getWalkthroughDetails).toHaveBeenCalled());
    controller.abort();
    finish({ id, name: "Cancelled private notes" } as NonNullable<Awaited<ReturnType<typeof getWalkthroughDetails>>>);
    const response = await execution;
    expect(response.status).toBe(499);
    expect(await response.text()).not.toContain("Cancelled private notes");
  });
  it("returns generic service failures without leaking internal errors", async () => {
    vi.mocked(getWalkthroughDetails).mockRejectedValue(new Error("sensitive database information"));
    const result = await POST(request("walkthrough_read", { id }));
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("sensitive");
  });
  it("projects list records without owner identifiers or signed storage URLs", async () => {
    vi.mocked(getWalkthroughsPage).mockResolvedValue({ walkthroughs: [{ id, name: "Test", address: null, status: "active", updated_at: "2026-10-09", owner_id: "private-owner", thumbnail: { signedUrl: "secret-url" } }], pageInfo: { hasNextPage: false, nextCursor: null } } as Awaited<ReturnType<typeof getWalkthroughsPage>>);
    const response = await POST(request("walkthrough_list"));
    const text = await response.text();
    expect(text).toContain("Test");
    expect(text).not.toContain("private-owner");
    expect(text).not.toContain("secret-url");
    expect(getWalkthroughsPage).toHaveBeenCalledWith({ limit: 25, cursor: null });
  });
});
