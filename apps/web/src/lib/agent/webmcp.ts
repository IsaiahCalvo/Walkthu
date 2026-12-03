import { agentTools, toolResult } from "./tools";

type ToolDefinition = (typeof agentTools)[number];
type BrowserTool = Omit<ToolDefinition, "annotations"> & {
  annotations: ToolDefinition["annotations"] & { consequentialHint: boolean; untrustedContentHint: boolean };
  execute: (args: unknown, options?: { signal?: AbortSignal }) => Promise<unknown>;
};
type ModelContext = {
  registerTool: (tool: BrowserTool, options?: { signal: AbortSignal }) => void | Promise<void>;
  unregisterTool?: (name: string) => void;
};
type SupportsModelContext = { modelContext?: ModelContext };

export function registerWebMcp(
  browserNavigator: Navigator & SupportsModelContext = navigator,
  browserDocument: Document & SupportsModelContext = document,
  fetchImpl = fetch,
) {
  try {
    if (localStorage.getItem("walkthru.webmcp") === "off") return;
  } catch {
    // Storage can be disabled by the browser.
  }

  const contexts = new Set([browserNavigator.modelContext, browserDocument.modelContext]);
  const registrations: { context: ModelContext; name: string }[] = [];
  const controller = new AbortController();

  for (const context of contexts) {
    if (typeof context?.registerTool !== "function") continue;
    for (const tool of agentTools) {
      try {
        const registered = context.registerTool({
          ...tool,
          annotations: {
            ...tool.annotations,
            consequentialHint: !tool.annotations.readOnlyHint,
            untrustedContentHint: true,
          },
          execute: async (args, options) => {
            const signal = options?.signal
              ? AbortSignal.any([options.signal, controller.signal])
              : controller.signal;
            try {
              if (localStorage.getItem("walkthru.webmcp") === "off") {
                return toolResult("Walkthru browser tools are disabled.", true);
              }
            } catch {
              // Storage can be disabled by the browser.
            }
            try {
              if (signal.aborted) return toolResult("Tool call cancelled.", true);
              const response = await fetchImpl("/api/agent/tools", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                headers: { "Content-Type": "application/json", "X-Walkthru-WebMCP": "1" },
                body: JSON.stringify({ name: tool.name, arguments: args }),
                signal,
              });
              const result = await response.json();
              return response.ok ? result : toolResult(result.error ?? "Walkthru could not run the tool.", true);
            } catch {
              return toolResult(signal.aborted ? "Tool call cancelled." : "Walkthru could not run the tool.", true);
            }
          },
        }, { signal: controller.signal });
        if (registered) {
          // Current browsers remove pending and active tools using the signal.
          // A second alias may reject asynchronously if both share a registry.
          void registered.then(() => {
            if (!controller.signal.aborted) registrations.push({ context, name: tool.name });
          }).catch(() => {});
        } else {
          registrations.push({ context, name: tool.name });
        }
      } catch {
        // A browser may expose both objects but share one registration table.
      }
    }
  }

  return () => {
    controller.abort();
    for (const { context, name } of registrations) {
      try {
        context.unregisterTool?.(name);
      } catch {
        // AbortSignal-aware browsers may have removed this registration already.
      }
    }
  };
}
