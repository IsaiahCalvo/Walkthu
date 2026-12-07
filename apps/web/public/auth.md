# Walkthru for agents

Walkthru agents can work with templates, Categories, walkthroughs, floors, nodes, and node notes. The tool list describes each operation and its inputs.

## Use WebMCP in a signed-in tab

Sign in to Walkthru in a browser that supports WebMCP. The app registers its tools through `navigator.modelContext` or `document.modelContext`, depending on the browser. Calls use the signed-in tab's session. Start with `walkthru_whoami`.

To turn off the tools for this browser and site, set `localStorage['walkthru.webmcp'] = 'off'` and reload. Remove that setting and reload to restore them.

## Connect a remote MCP client

Set the transport to Streamable HTTP and use `https://walkthru.kalvoe.com/api/mcp` as the server URL. Configure the client to send `Authorization: Bearer <access_token>` on every POST. Store the token in the client's secret settings.

You can use either of these credentials.

- A Walkthru Supabase user access token for the same project Walkthru uses. Calls follow the user's permissions, including active company membership.
- A Kal Voe `sat_` access token issued by Survey. Follow the [Survey user-claimed sign-in flow](https://survey.kalvoe.com/auth.md) to get approval and exchange the device code for a token. The current issuer grants `read`. Write tools require `write` as well. Walkthru restricts shared-token access to records the token holder owns, including on company walks. Refresh or revoke through Survey.

The endpoint uses JSON responses and caps request bodies at 64 KiB. Along with the bearer header, send `Content-Type: application/json` and `Accept: application/json, text/event-stream`. Send `initialize` first, then the `notifications/initialized` notification, which returns an empty HTTP 202. Send the negotiated version in `MCP-Protocol-Version` on later requests. Use `tools/list` to discover schemas and `tools/call` to run a tool. A plain GET returns discovery JSON.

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

Send the same bearer header to the routes below. POST and PATCH take JSON. The floor upload also takes multipart form data. Use the MCP schemas for field names and leave out IDs already in the path. List endpoints take `limit` and `offset` and return `nextOffset` when more items are available.

| Path | Methods |
| --- | --- |
| `/api/agent/templates` | GET, POST |
| `/api/agent/templates/{templateId}` | GET, PATCH, DELETE |
| `/api/agent/templates/{templateId}/categories` | POST |
| `/api/agent/templates/{templateId}/categories/{categoryId}` | PATCH, DELETE |
| `/api/agent/walkthroughs` | GET, POST |
| `/api/agent/walkthroughs/{walkthroughId}` | GET |
| `/api/agent/walkthroughs/{walkthroughId}/floors` | POST |
| `/api/agent/walkthroughs/{walkthroughId}/nodes` | GET, POST |
| `/api/agent/walkthroughs/{walkthroughId}/nodes/{nodeId}` | PATCH, DELETE |
| `/api/agent/walkthroughs/{walkthroughId}/nodes/{nodeId}/note` | POST |
| `/api/agent/walkthroughs/{walkthroughId}/kvjob` | GET |

Template writes require ownership. Pass `organizationId` to `walkthru_create_template` to create a company template as an active member. Category `icon` sets a glyph of up to two characters. Category `fields` and `defaults` accept JSON objects.

Use `walkthru_add_floor` to attach a PDF, PNG, JPEG, or WebP to a walkthrough. Pass `walkthroughId`, `name`, optional `levelIndex` (defaults to 0), `fileName`, `mimeType`, and padded `base64` without a data URL prefix. The result contains `floorId` and `pageCount`. For larger plans, POST the same JSON to the floor upload route with the walkthrough ID in the URL. A multipart request takes `name`, optional `levelIndex`, and `file`. The route caps each plan at 10 MiB. To supply a PDF first-page JPEG, use `previewBase64` in JSON or `preview` in multipart. A preview can be up to 300 KiB and 1280 pixels on its longest side. Deployments with PDF preview enforcement require it.

`walkthru_get_walkthrough` returns the source plan's `pageCount` for each floor. When placing nodes, use a zero-based page index and coordinates from 0 to 1. `walkthru_create_node` accepts optional `location`. `walkthru_upsert_node_note` creates or replaces a node's typed note using plain `text` and returns its ID, update time, and version. Pass `expectedVersion` to guard a write against concurrent changes, or use `0` to require a new note. A stale version returns a conflict.

`walkthru_export_kvjob` has read scope on stable and Nightly. It returns `downloadUrl`, `fileName`, and `uncategorizedNodesLeftOut`. Fetch the URL with the same bearer header. A browser agent can fetch it in its signed-in tab with the same-origin `X-Walkthru-WebMCP: 1` header. The zip includes text notes and supported media on categorized nodes. When applicable, the download headers `X-Kvjob-Nodes-Left-Out` and `X-Kvjob-Media-Left-Out` report omissions.

## Deployment

The routes run in Walkthru's Cloudflare Pages Functions. Apply the KAL-869, agent write tools, and invite/R2 migrations to the shared Supabase database before deploying. It adds the Category fields and write functions to the Walkthru schema and exposes the issuer's approved token records to the service role through `public.agent_tokens`. The Pages deployment uses the existing Supabase service role secret for shared tokens. To allow cross-origin browser clients, set `WALKTHRU_AGENT_ALLOWED_ORIGINS` to a comma-separated list of exact origins. Add no origin setting for a remote client that sends no Origin header.
