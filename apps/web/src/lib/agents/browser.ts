import type {} from "webmcp-types";
import { publicToolCatalog, validateToolInput } from "./catalog";

export async function registerBrowserTools(
  context: WebMCP.ModelContext,
  signal: AbortSignal,
  navigate: (path: string) => void,
  request: typeof fetch = fetch,
) {
  await Promise.all(publicToolCatalog().map(async (tool) => {
    await context.registerTool({ ...tool, execute: async (input, options) => {
      if (signal.aborted || options.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (!validateToolInput(tool.name, input)) throw new Error("Invalid tool arguments");
      const response = await request("/api/agents/tools", {
        method: "POST", credentials: "same-origin", redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tool.name, input }),
        signal: AbortSignal.any([signal, options.signal]),
      });
      if (!response.ok) throw new Error(response.status === 401 ? "Sign in to Walkthrough first" : "Tool request failed");
      const data = await response.json();
      if (signal.aborted || options.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (tool.name === "walkthrough_home") navigate("/");
      if (tool.name === "walkthrough_open") navigate(`/walkthroughs/${input.id}`);
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    } }, { signal });
  }));
}
