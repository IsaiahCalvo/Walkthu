// Walkthru shim for Survey's src/agent/webmcp.js (KAL-953). Survey's page
// engine registers itself with Survey's in-app agent; Walkthru has no such
// agent, so registering does nothing. Walkthru's own file, never synced.
export function registerAgentViewer() {
  return () => {};
}
