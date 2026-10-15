import { getCurrentUser } from "@/lib/auth";
import { getWalkthroughsPage } from "@/lib/walkthrough-read-model/list";
import { getWalkthroughDetails } from "@/lib/walkthrough-read-model/details";
import { getTemplates } from "@/lib/walkthrough-read-model/templates";
import { type AgentToolName, publicToolCatalog, validateToolInput } from "@/lib/agents/catalog";
import { projectAgentNotesContent } from "@/lib/agents/notes-projection";

const respond = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});

export async function GET() {
  return respond({ transport: "WebMCP", authentication: "existing Supabase browser session", tools: publicToolCatalog() });
}

export async function POST(request: Request) {
  const cancelled = () => respond({ error: "Tool request cancelled" }, 499);
  if (request.signal.aborted) return cancelled();
  // Browser tools use existing cookie auth and RLS; this is not a public bearer-token API.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return respond({ error: "Forbidden origin" }, 403);
  if (request.headers.get("sec-fetch-site") === "cross-site") return respond({ error: "Forbidden origin" }, 403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return respond({ error: "JSON required" }, 415);
  const user = await getCurrentUser();
  if (request.signal.aborted) return cancelled();
  if (!user) return respond({ error: "Sign in required" }, 401);
  let body: { name?: unknown; input?: unknown };
  try {
    const text = await request.text();
    if (text.length > 4096) return respond({ error: "Request too large" }, 413);
    body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) return respond({ error: "Invalid request" }, 400);
  } catch { return request.signal.aborted ? cancelled() : respond({ error: "Invalid JSON" }, 400); }
  if (request.signal.aborted) return cancelled();
  if (typeof body.name !== "string" || !validateToolInput(body.name, body.input)) return respond({ error: "Invalid tool or arguments" }, 400);
  const name = body.name as AgentToolName;
  const input = body.input;
  try {
    if (name === "walkthrough_home") return respond({ opened: "home" });
    if (name === "walkthrough_list") {
      const page = await getWalkthroughsPage({ limit: Number(input.limit ?? 25), cursor: input.beforeId ? { id: String(input.beforeId), updatedAt: String(input.beforeUpdatedAt) } : null });
      if (request.signal.aborted) return cancelled();
      return respond({ walkthroughs: page.walkthroughs.map(({ id, name, address, status, updated_at, stats }) => ({ id, name, address, status, updatedAt: updated_at, stats })), pageInfo: page.pageInfo });
    }
    if (name === "template_list") {
      const templates = await getTemplates();
      if (request.signal.aborted) return cancelled();
      return respond({ templates: templates.map(({ id, name, description, nodeTypes }) => ({ id, name, description, nodeTypes: nodeTypes.map(({ id, name }) => ({ id, name })) })) });
    }
    const details = await getWalkthroughDetails(String(input.id), { detailLevel: name === "walkthrough_open" ? "initial" : "full" });
    if (request.signal.aborted) return cancelled();
    if (!details) return respond({ error: "Walkthrough not available" }, 404);
    if (name === "walkthrough_open") return respond({ opened: details.id });
    // A catalog addition must deliberately implement server behavior before it can ship.
    if (name !== "walkthrough_read") {
      const unhandled: never = name;
      throw new Error(`Missing agent tool handler: ${unhandled}`);
    }
    return respond({ id: details.id, name: details.name, address: details.address, status: details.status,
      floors: details.floors.map(({ id, name, level_index }) => ({ id, name, levelIndex: level_index })),
      pins: details.nodes.map(({ id, floor_id, title }) => ({ id, floorId: floor_id, title })),
      notes: details.notes.map(({ id, node_id, floor_id, text, updated_at }) => ({ id, nodeId: node_id, floorId: floor_id, ...projectAgentNotesContent(text), updatedAt: updated_at })),
    });
  } catch { return request.signal.aborted ? cancelled() : respond({ error: "Tool temporarily unavailable" }, 503); }
}
