# Agent-native Walkthrough

## Implemented integration

WebMCP uses the current W3C Community Group imperative API,
`document.modelContext.registerTool(tool, { signal })`, and pinned
`webmcp-types@0.1.10`. No runtime polyfill, browser extension, external script or
cross-origin exposure is added. Ordinary browsers continue using the same UI.
Supporting browsers register five tools only after sign-in. An AbortController
removes registrations on unmount/sign-out and cancels in-flight work.

The catalog in `apps/web/src/lib/agents/catalog.ts` is the single discovery and
registration source. `GET /api/agents/tools` describes it without private data.
`POST /api/agents/tools` validates arguments, requires the existing Supabase
session, checks browser origin and uses the existing RLS-backed read models.
It is a browser-session adapter, not an MCP JSON-RPC server or bearer-token API.

Tools currently cover paginated walkthrough listing, walkthrough floors/pins/
Notes text and canvas counts, template categories, opening an accessible
walkthrough and Home.
Navigation is checked by the server before the browser changes route. Storage
capability URLs, share identities, owner IDs and credentials are excluded.
Returned user content is explicitly untrusted. There are no mutation tools,
paid AI calls, transcription jobs, external exports or deployment tools.

## Notes access decision

The existing `walkthrough_read` tool covers Notes; the catalog remains five tools.
It accepts only `{ id: <walkthrough UUID> }` and loads full details through the
existing session-aware, RLS-backed read model. Every returned note retains its
`id`, `nodeId`, `floorId` and `updatedAt`, so walkthrough, floor and pin scopes are
explicit. Access to a canvas document does not grant access to another scope.

Unified Notes presents rich text, lists, tables, textboxes, shapes and ink on one
browser canvas in the existing right-rail Notes tab. It uses the same scoped
document IDs, save actions and semantic read projection. This UI change adds no
agent tool, raw-document write endpoint or permission system.

Paragraph and list alignment persists as an optional native `prop:alignment`
property with exactly `left`, `center` or `right`; an absent property retains
the existing left-aligned behavior. Native loading and authenticated saving
validate this property before mounting the editor or calling the existing Notes
RPC. Inline formatting, list text and table cells retain their semantic text in
the read projection. Alignment and formatting attributes are presentation data
and do not become agent arguments, extra text or access grants.

An optional root-page `prop:canvasOrigin` stores the sheet corner as a native
two-number tuple, each finite and between -10,000,000 and zero. Native loading
and authenticated saving validate its placement, shape and retained values;
older documents without it and valid negative object positions remain readable.
The editor persists origin metadata with an authorized content edit. Loading,
readonly views, selection and viewport navigation do not create a save. Origin
coordinates stay out of the semantic agent projection and tool input schemas.

`text` contains bounded semantic Notes text, never the persisted envelope.
`content` contains only `kind`, `version`, `blockCount` and `shapeCount`. A valid
canvas returns `kind: "canvas"`, `version: 1` and its validated summary counts;
legacy content returns extracted text and null version/counts. Empty content is
marked `empty`; malformed or unsupported envelopes are marked `unavailable`
with null text. Malformed serialized legacy editor content is also withheld as
`unavailable`; ordinary plain notes remain readable and browser recovery retains
the original content. Canvas summaries are user content and may be stale; counts are
descriptive metadata, not proof that a document has no content. Binary Yjs
updates, preserved legacy payloads, image/link attributes, media URLs and
recognizable credential strings are excluded from the projection.

`walkthrough_open` continues to open an accessible walkthrough. Its right-rail
Notes tab, pin popup, sidebar and expanded sheet remain available through the
ordinary browser UI. No separate Notes navigation intent is advertised. Pending
browser executions abort on sign-out/unmount or execution cancellation; cancelled
server reads withhold
their results. Read-model requests already in progress may finish internally.

All Notes content, shape and table writes, media uploads, deletion, formatting,
alignment and checklist edits remain browser-only. Continuous-sheet focus and
reveal, pan/zoom, toolbar controls and Notes help are also browser-only: they
operate on the mounted editor's selection, viewport and current input surface.
Landscape keyboard expansion, caret reveal and Safari viewport bounds also stay
browser-only: they adapt the mounted editor without changing content permissions.
Camera-following formatting, list toggle-off, creation-tool cancellation and
combined idle pan/object selection remain within that browser-only boundary.
Drag-out primitives, free line/arrow movement and endpoint/midpoint curve handles
also remain browser-only. Connector-only `walkthruCurve` is a finite bounded atomic
two-number displacement validated on native load and authenticated save, including
retained history. It is excluded from agent projections; the five read/navigation
tools and their authorization requirements stay unchanged.
Callout creation, rich-label editing, leader placement and handles are also
browser-only because they depend on the mounted canvas and deliberate spatial
gestures. Its native paragraph/list text remains readable through
`walkthrough_read`. Connector-only `walkthruCalloutKnee` is an atomic bounded
two-number tuple; load/save guards validate current and retained values, the
single native note attachment and free pointer tip. These presentation details
are omitted from semantic reads. Discovery, schemas, dispatch and registrations
remain the same five authorized read/navigation tools.
The existing read/navigation tools provide scoped content and walkthrough
navigation; they expose neither these local controls nor editor mutations.
Notes image, video and audio insertion, upload cancellation, playback and compact
sync retry remain browser-only: they require a chosen local file or the mounted
canvas and a deliberate user action. Save authorization checks every current and
retained stable media reference against the exact walkthrough and node scope.
Semantic reads expose no media IDs, signed URLs, file bytes or placement geometry.
Discovery, runtime schemas, dispatch and registrations remain the same five tools.
A separate owner-reviewed agent write/delegation design is required before any
editing tool is exposed. Readonly views keep semantic content readable and
disable editing commands, including alignment. AgentID remains disabled by
default and durable Auth.md delegation remains unimplemented.

## AgentID: sign-in wired, not activated

The exporting chat checked the official AgentMail CLI version 0.9.0 with
version/help only. It is optional tooling, not a product runtime dependency, and
is not installed in this fresh snapshot. No account, app registration or hosted
auth settings were created or changed. Install outside the repository only when
needed for an owner-authorized registration task.

The app has a conditional **Continue with AgentID** button, a server OAuth
start action and `/auth/callback` PKCE exchange using the existing Supabase SSR
client. It requests `openid email profile` from `custom:agentid`. It does not
request owner personal information scopes, copy credentials or expose provider
errors. Redirects use a validated canonical origin, never forwarded host/next
parameters. Defaults remain disabled.

An administrator must first register this application with AgentID and configure
Supabase's custom OIDC provider using the official CLI/provider documentation.
This requires account participation and changes hosted authentication settings;
it was not performed as part of this local integration. Review verified-identity
and account-linking policies. AgentID identity/owner claims are not authorization
to someone else's walkthroughs. Existing RLS remains the authority.

After provider setup and redirect allowlist review, configure server environment:

```
AGENTID_ENABLED=true
NEXT_PUBLIC_APP_URL=https://your-canonical-walkthrough-host
```

The AgentID application registers the hosted Supabase `/auth/v1/callback`;
Supabase's redirect allowlist must also permit the app's `/auth/callback`.
Use separate local/production callback registration as appropriate. Keep
provider secrets in the auth service's protected configuration. Do not place
secrets in public Next environment variables, committed files or runbooks.
Test with an authorized test account before production enablement. Version/help
inspection alone is not evidence that the provider login works.

## WorkOS Auth.md: discovery available, credential protocol pending

`GET /auth.md` is a readable access guide and honestly states protocol status.
Auth.md is an open credential protocol, not an npm package that makes an app
compliant merely by installing it. WorkOS's reference implementation was reviewed
at https://github.com/workos/auth.md (b53c9edfbfeea679b617727ebca9ba436bade794).
No WorkOS account or paid service is needed for this read-only guide.

Full protocol support requires a production authorization service with trusted
ID-JAG issuers/JWKS, audience/signature/expiry validation, durable replay detection,
identity registration, user-visible owner claim/approval, scoped short-lived token
issuance, revocation and authenticated security-event delivery. Delegated tokens
also need an explicit server authorization layer compatible with existing
Supabase RLS. An AgentID sign-in is not itself such a delegation service.

No OAuth protected-resource/authorization-server metadata, identity exchange,
claim endpoint or grant is advertised until those features actually work. The
reference demo's in-memory grant store and mock providers are not installed as
production auth. Choosing/deploying that service, migrations and registering
trusted issuers requires a separate reviewed implementation; unattended API
access remains unavailable in this patch.

## Required pattern for future features

1. Decide whether a feature is browser-only, read access or a consequential action.
   Document the reason for browser-only features without inventing a tool entry.
   For features exposed as tools, add the implemented tool to the shared catalog
   with a specific description, strict schema, untrusted-content annotations and
   accurate read-only/consequential hints.
2. Validate again on the server; schemas and annotations are discovery hints,
   not authorization. Reuse existing session-aware domain services and RLS.
3. Expose only necessary fields. Never return tokens, cookies, share identities,
   signed storage URLs or secret environment values by default.
4. For writes, require explicit user review of the concrete action and use existing
   authorization, validation, idempotency and audit behavior. Do not auto-expose
   every server action. Paid jobs, sharing and deletion need deliberate design.
5. Add access-denial, bad-input and cancellation tests; keep unsupported browsers
   working. Update `/auth.md` and this document when capability status changes.
6. When delegated auth exists, add least-privilege scopes and durable revocation
   to that feature. Identity claims must never silently expand account permissions.

## Keeping integrations current

The catalog is the shared source for browser registration, HTTP discovery and the
live /auth.md tool list. Input validation now reads that same schema rather than
maintaining separate rules for individual tool names. Supported property types
are explicitly typed; adding a new type requires extending validation deliberately.
Pagination cursor dependencies are published and enforced together.

Each tool declares read-only and consequential hints explicitly. These are
metadata, not authorization. Server dispatch is exhaustive over AgentToolName:
a catalog addition without a server branch fails TypeScript compilation. Native
registration/discovery consistency, signed-out denial for every tool, and the
live access guide are checked by tests as the catalog changes.

For each user-facing feature, record its agent-access decision: browser-only,
read/navigation tool, or reviewed action. Include schemas, permissions, output
projection, cancellation, tool annotations and acceptance tests in the same
change. Add explicit user review/idempotency/auditing before exposing writes or
paid operations. Review navigation handling for any new navigation tool. A
successful build proves coverage, not that arbitrary new actions are safe.

Use the current published API specification and pinned type package when
upgrading WebMCP; review upstream changes during feature or dependency work.
Do not auto-upgrade or schedule paid monitoring. Run the focused suite with:

```sh
VITEST_MAX_WORKERS=2 npm run test -w @walkthrough/web -- src/lib/agents/agents.test.ts src/lib/agents/notes-projection.test.ts src/app/api/agents/tools/route.test.ts src/app/auth/agentid.test.ts src/app/auth.md/route.test.ts
```

Follow AGENTS.md for full verification after code changes. Browser support is
experimental: unsupported browsers retain the ordinary UI. Test actual
registration/execution in a supporting browser when an authorized signed-in
preview is available; passing mocks do not prove live native execution.

## Sources and verified capability status

Official pages were read directly on October 9, 2026 through this working cloud
runtime's inherited proxy with TLS verification:

- https://openai.com/webmcp-challenge/ describes WebMCP as experimental and says
  ChatGPT's in-app browser supports it. Challenge submissions are closed.
- https://www.agentid.com/developers describes standard OpenID Connect, stable
  agent identity/email and optional verified human-owner information. Identity
  does not replace account authorization. CLI onboarding requires account setup.
- https://workos.com/auth-md/docs describes agent-verified and user-claimed
  registration flows discovered through /auth.md. Neither is implemented here.

Implementation references: https://github.com/webmachinelearning/webmcp,
https://www.npmjs.com/package/webmcp-types and https://github.com/workos/auth.md.
Pinned webmcp-types0.1.10 remains installed. Earlier restricted-chat network
failures are historical; the current runtime reports unrestricted/enforced.
No claim is made that every upstream website is accessible.

Restoration checks: twenty focused tests, all workspace typechecks and signed-out
browser/endpoint smoke passed in this working chat before maintenance edits.
Historical exporting-chat full verification passed2073 application tests +11
bundle checks and lint. New focused maintenance suite passed27 tests; current
full verification results are recorded in /workspace/WALKTHRU_READINESS.md.
Bundled Chromium lacks document.modelContext; live authenticated native-agent
execution and AgentID-provider login remain unverified. No account registration,
hosted auth changes, deployment, challenge submission or personal Chrome access
was performed.

## Remaining owner decisions

AgentID is disabled. Full Auth.md durable grants/registration/issuance, issuer
verification, replay prevention, expiry/revocation and RLS-compatible delegation
remain unimplemented. Isaiah must approve whether unattended agents get
read-only delegated access, distinct agent accounts, or reviewed read/edit
access before that layer is implemented or enabled. A browser-session tool
adapter is not an MCP JSON-RPC server or an autonomous bearer-token API.
