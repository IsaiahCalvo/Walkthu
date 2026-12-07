# Agent-surface audit evidence (Walkthru)

Local MCP tests and inventory captures. No secrets. Made-up tokens only.

- walkthru-01-mcp-tests-pass.png — 57 Walkthru agent tests passed
- walkthru-02-tool-list.png — MCP/WebMCP tool list vs human gaps
- walkthru-03-rest-vs-mcp.png — REST missing whoami and recordings
- walkthru-04-no-cli.png — no product CLI
- suite-01-inconsistent-interfaces.png — three-app comparison

Pass 2 (2026-12-07, headed WebMCP + kvjob round trip):

- walkthru-05-own-kvjob-rejected.png — importer Zod enum rejects sourceApp "walkthru"
- walkthru-06-guest-webmcp-zero-tools.png — 0 WebMCP tools on landing; guests skipped; phone has only floor REST
- walkthru-07-mcp-unauth-401.png — POST /api/mcp without token, 401 in 20 ms
- walkthru-08-headed-landing.png — Chrome 157 screenshot of local Vite landing
- walkthru-09-chrome-no-native-webmcp.png — Chrome 157 still has no navigator.modelContext
- roundtrip-report.json / field-return-report.json / webmcp-probe.json / webmcp-execute.json — timings and tool lists
