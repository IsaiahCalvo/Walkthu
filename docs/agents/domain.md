# Domain Docs

Walkthru uses one shared project context across web, mobile, and shared packages.

Before exploring or planning, read the root `CONTEXT.md` when it exists and any relevant decisions under `docs/adr/`. These files are created and expanded only when the domain-modeling workflow resolves real terminology or a lasting architectural decision.

Use the glossary's established terms in issues, specs, tests, and code. If a needed concept is missing, resolve it through domain modeling instead of silently inventing competing language.

If proposed work conflicts with an existing architectural decision, surface the conflict instead of silently overriding it.

For every user-facing feature, follow [the agent-access contract](../agent-native.md#required-pattern-for-future-features).
Record browser-only decisions with their reasons; add discovery entries only for
implemented server tools with matching schemas, authorization and cancellation
coverage. Notes alignment, checklist edits and sheet/toolbar navigation remain
browser-only. The existing `walkthrough_read` projection retains formatted
paragraph/list text and table-cell semantics while omitting native updates,
presentation attributes, preserved legacy payloads and media capabilities.
Keep the shared catalog, live `/auth.md` guide and capability status synchronized
without implying AgentID activation or durable delegated grants.
