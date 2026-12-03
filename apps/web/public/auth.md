# Walkthru for agents

Walkthru agents can work with templates, Categories, walkthroughs, and nodes. The tool list describes each operation and its inputs.

## Use WebMCP in a signed-in tab

Sign in to Walkthru in a browser that supports WebMCP. The app registers its tools through `navigator.modelContext` or `document.modelContext`, depending on the browser. Calls use the signed-in tab's session. Start with `walkthru_whoami`.

To turn off the tools for this browser and site, set `localStorage['walkthru.webmcp'] = 'off'` and reload. Remove that setting and reload to restore them.

## Connect a remote MCP client

Set the transport to Streamable HTTP and use `https://walkthru.kalvoe.com/api/mcp` as the server URL. Configure the client to send `Authorization: Bearer <access_token>` on every POST. Store the token in the client's secret settings.

You can use either of these credentials.

- A Walkthru Supabase user access token for the same project Walkthru uses. Calls follow the user's permissions, including active company membership.
- A Kal Voe `sat_` access token issued by Survey. Follow the [Survey user-claimed sign-in flow](https://surveytool.app/auth.md) to get approval and exchange the device code for a token. The current issuer grants read access. Walkthru enforces the scopes on each call and restricts shared-token access to records the token holder owns, including on company walks. Refresh or revoke through Survey.

The endpoint uses JSON responses and needs no separate server or process. Along with the bearer header, send `Content-Type: application/json` and `Accept: application/json, text/event-stream`. Send `initialize` first, then the `notifications/initialized` notification, which returns an empty HTTP 202. Send the negotiated version in `MCP-Protocol-Version` on later requests. Use `tools/list` to discover schemas and `tools/call` to run a tool. A plain GET returns discovery JSON.

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2025-11-25",
    "capabilities": {},
    "clientInfo": { "name": "my-agent", "version": "1.0" }
  }
}
```

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": { "name": "walkthru_whoami", "arguments": {} }
}
```

## Use the REST API

Send the same bearer header to the routes below. POST and PATCH take JSON. Use the MCP schemas for field names and leave out IDs already in the path. List endpoints take `limit` and `offset` and return `nextOffset` when more items are available.

| Path | Methods |
| --- | --- |
| `/api/agent/templates` | GET, POST |
| `/api/agent/templates/{templateId}` | GET, PATCH, DELETE |
| `/api/agent/templates/{templateId}/categories` | POST |
| `/api/agent/templates/{templateId}/categories/{categoryId}` | PATCH, DELETE |
| `/api/agent/walkthroughs` | GET, POST |
| `/api/agent/walkthroughs/{walkthroughId}` | GET |
| `/api/agent/walkthroughs/{walkthroughId}/nodes` | GET, POST |
| `/api/agent/walkthroughs/{walkthroughId}/nodes/{nodeId}` | PATCH, DELETE |
| `/api/agent/walkthroughs/{walkthroughId}/kvjob` | GET |

Template writes require ownership. Category `fields` and `defaults` accept JSON objects and are stored on the Category. A new walkthrough starts without a floor plan. Add a plan in Walkthru before placing nodes. Use a zero-based page index and normalized coordinates from 0 to 1.

The `walkthru_export_kvjob` tool returns a download URL and file name. A remote client fetches the URL with the same bearer header. A browser agent uses its tab's session. Export is available wherever the existing Suite feature is on in Walkthru Nightly.

## Deployment

The routes run in Walkthru's Cloudflare Pages Functions. Apply the KAL-869 migration to the shared Supabase database before deploying. It adds the Category fields and write functions to the Walkthru schema and exposes the issuer's approved token records to the service role through `public.agent_tokens`. The Pages deployment uses the existing Supabase service role secret for shared tokens. To allow cross-origin browser clients, set `WALKTHRU_AGENT_ALLOWED_ORIGINS` to a comma-separated list of exact origins. Add no origin setting for a remote client that sends no Origin header.
