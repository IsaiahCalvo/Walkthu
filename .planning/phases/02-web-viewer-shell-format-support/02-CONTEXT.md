# Phase 2: Web Viewer Shell + Format Support - Context

**Gathered:** 2026-04-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Replace the form-style walkthrough detail page with a real full-screen viewer (top bar, left rail of "floors", floating toolbar, zoom). Render multi-page PDFs natively via `react-pdf` and PNG / JPG / HEIC images. Auto-save with "saved Xm ago". Rebuild the upload pipeline that Phase 1's CONC-01 spike found silently drops PDFs. **Wrap the web app in a tab-based shell modeled on Drawboard PDF** — Home is its own tab, each open walkthrough is its own tab. Pin tap-to-place, popups, sidebar, and notes drawer are Phase 3. Mobile is unchanged this phase (Phase 4 owns the mobile canvas — and explicitly confirms NO tabs on mobile).

</domain>

<decisions>
## Implementation Decisions

### Tab-based web shell (replaces the legacy single-page detail flow)

- **D-01:** Web app runs in a tab-based shell modeled on **Drawboard PDF**. Tabs sit above the viewer's top bar. The **Home tab** is always present and **cannot be closed**. Each open walkthrough is its own tab. **Mobile is explicitly NOT tabbed** — mobile keeps the existing Home → tap → open → back-to-home flow (Phase 4 honors this).
- **D-02:** Re-clicking a walkthrough that's already open **focuses the existing tab** (no duplicate tabs). Walkthrough tabs have a hover-X close button. The Home tab has no X.
- **D-03:** On browser reload (or app re-launch), **prompt the user**: "Reopen the tabs you had open, or start fresh with just Home?" — Chrome / Drawboard-style restore prompt, not silent restore. Open tab IDs persist in `localStorage`.
- **D-04:** **No "Done" button. No back arrow.** Navigation is entirely via tabs — click the Home tab to leave a walkthrough. (REQUIREMENTS.md VIEW-02 mentions a Done button; this decision overrides it.)

### Upload flow (full rebuild — legacy is broken per CONC-01)

- **D-05:** **Full polished rebuild of the upload UX**, not a minimal fix. Drag-drop zone, real-percentage progress bar (bytes-uploaded vs total), inline error banner with the specific reason + Retry button. The legacy silent-drop bug (CONC-01) gets fixed as part of this rebuild — diagnose root cause during planning.
- **D-06:** Upload available in **two places**: (a) the **Home tab** (primary path — uploading creates a walkthrough and opens it as a new tab) and (b) **inside an open walkthrough tab** as "Add floor" / "Replace source" (lets the user grow an existing walkthrough mid-session).
- **D-07:** Newly-created walkthroughs **always open with their first floor in place** — there is no "empty walkthrough tab" state for new walkthroughs. (Brownfield exception — existing 0-floor walkthroughs created by the broken legacy upload — see Deferred.)
- **D-08:** **Max upload size: 100 MB** per file. **Pre-upload validation** (extension + size) reports issues immediately rather than mid-stream.

### Format support

- **D-09:** Accept **PDF (single + multi-page), PNG, JPG / JPEG, HEIC**. **SVG rejected** with a clear message ("SVG isn't supported yet — try PDF, PNG, JPG, or HEIC"). Original uploaded file preserved unchanged in Supabase Storage as source of truth (FMT-04 — locked).
- **D-10:** **HEIC strategy: lazy-loaded JS decoder in browser.** A HEIC decoder library (e.g. `heic2any` or `libheif-js` — researcher's pick) is loaded on demand only when a HEIC asset opens; never in the main bundle. Original HEIC stays untouched in storage. Acceptable trade-off: HEIC pages take ~1 s longer on first render. **No server-side conversion.** Phase 2 must verify the lazy-load actually keeps HEIC code out of the main bundle (build-output / Lighthouse check).
- **D-11:** **Multi-page PDF = multi-floor walkthrough.** Each PDF page becomes its own "floor" in the left rail (FMT-03 — locked).

### Top-bar chrome (in-viewer)

- **D-12:** **Title is inline-editable** — click the title text in the top bar; it becomes an input; blur saves. No pencil icon, no settings menu. Matches the project's "no save button" auto-save principle.
- **D-13:** **Share button opens a modal** containing (a) the existing invite-by-email form (carried over from the legacy right-sidebar `inviteViewerAction`) and (b) a "Copy read-only link" option. Shared-walkthrough RLS gets hardened in Phase 6 (CONC-02 / CONC-03), but the UI lands here.
- **D-14:** **Recording dot is hidden in Phase 2.** Audio recording does not ship until Phase 5. The recording-status indicator (VIEW-02) reappears in Phase 5 with real recording state — no placeholder / grey / dead UI element this milestone.

### Empty state in viewer tab

- **D-15:** A walkthrough tab **cannot exist without at least one floor** — so the canvas-empty state is unreachable for newly-created walkthroughs (D-07 enforces this).
- **D-16:** Left rail (floors list) **hides entirely** when a walkthrough has zero floors; canvas takes full width. Rail appears the moment a first floor is added. (Useful for the brownfield-orphan case until that's resolved — see Deferred.)

### Claude's Discretion

- Continuous-scroll page rendering — virtualized vs render-all (default: virtualize once PDF page count > ~10).
- Zoom min / max bounds (must support `+`, `-`, fit-page, fit-width per VIEW-09; pinch-on-trackpad nice-to-have).
- Auto-save debounce timing (probably 500–1000 ms after last edit — feel-driven).
- Floor thumbnail rendering strategy — `react-pdf` `renderToCanvas` client-side vs server-side rasterization. Either is fine as long as thumbnails appear within ~1 s of opening a walkthrough.
- Tab visual styling, density, and pinned-Home-tab ornament (match Drawboard PDF / Chrome conventions).
- `localStorage` shape for "tabs open across sessions."
- Modal library or pattern for the Share modal — **no new heavyweight deps** per PROJECT.md constraint.
- How `/walkthroughs/[id]` composes with the tab shell on the Next 16 side (Next.js parallel routes vs a client-side tab manager rendering routes by tab ID vs an entirely client-side tab shell that owns navigation) — researcher should evaluate Next 16 docs first per AGENTS.md mandate.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase scope & locked decisions
- `.planning/PROJECT.md` — Milestone scope, tech stack, key decisions (native PDF on both platforms, originals preserved, no Stripe / transcription / etc.).
- `.planning/REQUIREMENTS.md` §VIEW-01..09, §FMT-01..05, §SAVE-01..02 — Acceptance criteria for Phase 2's 16 mapped requirements.
- `.planning/ROADMAP.md` Phase 2 — Goal + five success criteria.
- `.planning/phases/01-foundations-spikes/01-CONTEXT.md` — Phase 1 locked decisions (D-01..16). Especially: coordinate shape `{ pageIndex, xPct, yPct }`, "demo without embarrassment" bar, native PDF on web via `react-pdf`.

### Visual / UX targets
- `docs/mockups/walkthrough-screen.html` — **THE visual target.** Top bar, left rail, floating toolbar, zoom controls, dark theme. The user's stated goal is "make the HTML mock be the actual app." Phase 2 is the moment that becomes true.
- `docs/mockups/home-screen.html` — Home tab UX (uploads + walkthroughs list).
- `docs/mockups/node-panel-comparison.html` — Mostly a Phase 3 reference, but Phase 2 must NOT prevent the Phase 3 popup / sidebar work that follows.
- **External research target: Drawboard PDF** — tab-based shell pattern. The user explicitly cited this as the model. Researcher should look up Drawboard's tab UX (tab close, hover X, restore-on-launch prompt copy + behavior, focus-existing-tab on duplicate-open, Home-tab pinning) and document the patterns Phase 2 will adopt. Likely sources: Drawboard PDF web app at `app.drawboard.com`, Drawboard help docs, screenshots / videos from product reviews.

### CONC-01 finding (Phase 2 input)
- `.planning/phases/01-foundations-spikes/01-04-SUMMARY.md` — Plan 01-04 summary.
- `.planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md` — Failure-mode evidence: legacy upload silently drops PDFs (no `floors` row created). Phase 2 MUST rebuild upload alongside the viewer.
- `apps/web/src/app/walkthroughs/[id]/page.tsx` — Legacy form-style page being replaced. **Do not modify in research / scout phase** — read for context only; the new viewer replaces it.
- `apps/web/src/app/actions.ts` — Legacy `uploadFloorPlan` Server Action. The PDF branch never sets `floors.active_asset_id` (line 206), but the deeper "no floors row at all" failure observed in CONC-01 is uncertain — diagnose during planning. RLS, file-size, content-type, and the redirect-on-error flow are all suspect.

### Stack / framework guidance (NOT optional)
- `AGENTS.md` — **MANDATORY:** "This is NOT the Next.js you know. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices." Applies to ALL Phase 2 web code. App Router patterns, Server Actions, `proxy.ts` (not `middleware.ts`), and the `@supabase/ssr` 0.10.2 cookie API have changed since training-data Next.js.
- `.planning/codebase/STACK.md` §"Frameworks" — Next 16.2.4, React 19.2.4, `@supabase/ssr` 0.10.2, Tailwind 4 (`@tailwindcss/postcss`).
- `.planning/codebase/STRUCTURE.md` — Where new code lands. New components in `apps/web/src/components/`, new app-shell layout likely at `apps/web/src/app/layout.tsx` or a new route group, Server Actions in `apps/web/src/app/actions.ts`, walkthrough data layer in `apps/web/src/lib/walkthroughs.ts`.
- `.planning/codebase/CONVENTIONS.md` — kebab-case files, PascalCase components, `@/` path alias.
- `.planning/codebase/CONCERNS.md` §"PDF Preview Unvalidated", §"Encoding Artifacts", §"Hardcoded Node Coordinates" — Pre-existing high-severity items Phase 2 closes by rebuilding (encoding artifact lives in the legacy page that's being replaced).

### Locked contracts from Phase 1 (consumed by Phase 2)
- `packages/shared/src/coords.ts` — Locked coordinate math `{ pageIndex, xPct, yPct }` (fractions 0–1, rotation-aware). Phase 2 web viewer reads / writes node coords through these helpers — no direct px math. Snapshots in `packages/shared/src/__snapshots__/coords.test.ts.snap` are the canonical answer key. **Do not regenerate.**
- `packages/shared/src/outbox.ts` — Locked typed-outbox discriminated union. Phase 2 uses the `Walkthrough` / `Floor` / `FloorAsset` variants for any web-side mutation that ought to flow through the outbox in Phase 5. (Most Phase 2 mutations stay direct Server Actions for now per Phase 1 D-07 — the outbox is not wired into web yet.)

### Anti-patterns from Phase 1 (advisory, still in force)
- `.planning/phases/01-foundations-spikes/.continue-here.md` — Three advisory anti-patterns. The two that bite Phase 2:
  - **Plan literal-code runtime hole** — switches over a TS literal union must also have a runtime `default: throw RangeError(...)` arm. Applies to any Phase 2 format-detection switch (`format === "pdf"` etc.).
  - **`gsd-sdk` shim missing** — workflows reference `gsd-sdk query …`; only `gsd-tools` is installed. Resuming agents use `node ~/.claude/get-shit-done/bin/gsd-tools.cjs <subcommand>` for the equivalent.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable assets

- `apps/web/src/lib/walkthroughs.ts` — `getWalkthroughDetails()` and `signedAssetUrl()` (24 h expiry — already bumped this milestone). Already does parallel queries for floors / shares / nodes / etc. **Extend, don't replace** — the data shape is largely correct, just rendered differently in the new viewer.
- `apps/web/src/lib/floor-assets.ts` — `floorAssetFormatForFile()` + `storagePathForFloorUpload()`. Add HEIC support and tighten format detection for the rebuilt upload (also: the literal-union switch needs a runtime default arm — Phase 1 anti-pattern).
- `apps/web/src/components/app-header.tsx` — Existing app header. Likely retired or relocated under the new tab shell. Contents (user menu, sign-out) need to live somewhere in the new shell.
- `apps/web/src/lib/auth.ts` — `getCurrentUser()` / `requireUser()`. Phase 2 uses these unchanged.
- `apps/web/src/app/page.tsx` — Existing home page (walkthroughs list + upload). Becomes the **Home tab** content in the new shell.

### Established patterns

- **Server Actions for mutations** (`apps/web/src/app/actions.ts`) — `createWalkthroughAction`, `updateWalkthroughDetailsAction`, `addFloorPlanAction`, `inviteViewerAction`, `uploadFloorPlan`. Continue this pattern for the rebuilt upload + rename + share-invite. Auto-save in the viewer also goes via Server Actions (or a thin API route — planner's discretion).
- **Supabase server client via `@supabase/ssr`** (`apps/web/src/utils/supabase/server.ts`) — Used in RSCs and Server Actions. Phase 2 keeps this pattern. Do **NOT** introduce a separate Supabase client.
- **Tailwind 4 inline arbitrary colors** (e.g., `bg-[#f7f8fa]`). New viewer follows the mockup's dark palette (`#0f1115` background, `#14171f` chrome, etc.). The user's working tree shows `apps/web/src/app/globals.css` deleted; a new global stylesheet may be re-introduced by the planner.
- **`signedAssetUrl` 24 h expiry** (`apps/web/src/lib/walkthroughs.ts:179-186`). Long enough for typical sessions; client-side refresh on URL near-expiry is a nice-to-have but not Phase 2 scope.
- **Field naming:** camelCase in TypeScript, snake_case in DB (`floor_id`, `level_index`, etc.).

### Integration points

- `apps/web/src/app/page.tsx` — Becomes the **Home tab** content. Drag-drop zone takes over when the user has zero walkthroughs; shrinks to a card alongside the list once they have walkthroughs.
- `apps/web/src/app/walkthroughs/[id]/page.tsx` — Legacy page. **Replaced** by the new viewer. How `/walkthroughs/[id]` composes with the tab shell is the planner's call (Next.js parallel routes, a client-side tab manager rendering route segments by tab ID, or a fully client-side tab shell that owns navigation) — researcher must read Next 16 docs first.
- `apps/web/src/app/actions.ts` — `uploadFloorPlan`, `updateWalkthroughDetailsAction`, `inviteViewerAction`, `addFloorPlanAction`. All four survive but the upload flow is rebuilt; the rename Server Action gets called from the inline-editable title input on blur.
- `apps/web/src/utils/supabase/middleware.ts` + `apps/web/src/proxy.ts` — Next 16 session-refresh path. **Off-limits** (Phase 1 DO NOT CHANGE list — still applies).
- `packages/shared/src/types.ts` — `Node.x` / `Node.y` were swapped to `pageIndex` / `xPct` / `yPct` in Phase 1 (Phase 1 D-02). The legacy detail page references `node.x` / `node.y` (line 121, 308–309) — those are call-site compile errors the planner has to address (or punt to Phase 3 with explicit `// TODO Phase 3` comments per the Phase 1 ≤5-punts-per-file escape-hatch policy).
- `apps/web/next.config.ts` — Working tree shows it deleted in this session. Whatever the new viewer needs (e.g., `react-pdf` worker config, allowed image hosts) gets added back here. Planner should re-create it deliberately.

</code_context>

<specifics>
## Specific Ideas

- **Tab-based shell modeled on Drawboard PDF** — the user explicitly named this as the reference. Researcher should study Drawboard's tab close behavior, restore-on-launch prompt copy, hover-X positioning, focus-existing-tab on duplicate-open, and Home-tab pinning, and propose how to translate those patterns onto Next 16 + React 19.
- **Mockup-fidelity is the bar.** "I want the HTML mock to be the actual app." Match the dark palette, spacing, and tab placement closely. `docs/mockups/walkthrough-screen.html` is canonical.
- **"Saved Xm ago" indicator** in the viewer's top bar — relative time, updates after each save (per VIEW-02 + SAVE-02).
- **Inline-editable title** — click → input → blur saves. No save button anywhere in Phase 2.
- **Single drag-drop zone IS the empty-Home-tab content** — when the user lands on Home with zero walkthroughs, the drop zone fills the page. Once walkthroughs exist, the drop zone shrinks into a card alongside the list.
- **Brownfield: the user has at least two existing 0-floor "broken upload" walkthroughs** in the DB (per CONC-01 RESULTS). The Phase 2 plan must decide what happens when the user clicks one of these (see Deferred).

</specifics>

<deferred>
## Deferred Ideas

- **Brownfield 0-floor walkthroughs cleanup** — Existing walkthroughs in the DB with zero floors (created by the broken legacy upload) cannot open under the new "tab requires a file" rule (D-07). Options: a one-time SQL cleanup migration that deletes them (safe — they have no real data) OR a special "broken walkthrough — re-upload?" UI on the Home tab. **Decide during Phase 2 planning**, ship the cleanest fix, possibly fold the SQL migration into the CONC-04 work in Phase 6.
- Brownfield 0-floor walkthrough cleanup — deferred to Phase 6 alongside CONC-04 legacy-pin migration.
- **Tabs syncing across browser windows / devices** — Multi-window or web ↔ mobile tab sync — not in scope. Tabs are per-browser via `localStorage`.
- **Tab right-click context menu** ("Close other tabs", "Pin tab", "Duplicate tab", etc.) — Drawboard has these; we don't need them this milestone.
- **Pen + highlighter actual drawing** — VIEW-08 is explicit: buttons exist + toggle state, drawing logic stubbed. Real drawing is v2 (DRAW-01..03 in REQUIREMENTS.md).
- **Notes drawer** — NOTE-01 / NOTE-02 are Phase 3, not Phase 2. The notes-tool button on the toolbar exists in Phase 2; clicking it can be a no-op or open a "coming soon" hint until Phase 3 lands.
- **Conflict UI / version-aware sync** — Phase 5. Phase 2 mutations (rename, upload, share-invite) stay as direct Server Action upserts.
- **Real-device PDF render perf testing** — Phase 6 demo gate. Phase 2 ships when desktop Chrome renders correctly.
- **Mobile tab UX** — Phase 4 (and the user explicitly said NO tabs on mobile, so this is "deferred" only in the sense of "explicitly out of scope forever for v1, not just Phase 2").

</deferred>

## Acceptance Criteria

- **Given** a fresh app load (no tab IDs in `localStorage`), **when** the user lands on the web app, **then** they see only the Home tab with the home-screen content (drag-drop zone + walkthroughs list).
- **Given** the Home tab is active, **when** the user drops a PDF / PNG / JPG / HEIC into the drag-drop zone OR uses the file picker, **then** the file uploads with a real-percentage progress bar, the walkthrough is created with its first floor row, and a new walkthrough tab opens automatically with the rendered floor visible (within 3 s of upload completing on a 10 MB file on a typical broadband connection).
- **Given** the user uploads an SVG, **when** validation runs, **then** the upload is rejected pre-stream with a clear message ("SVG isn't supported yet — try PDF, PNG, JPG, or HEIC") and no walkthrough or floor row is created.
- **Given** a multi-page PDF is uploaded, **when** the walkthrough tab opens, **then** the left rail shows one entry per PDF page (each as its own "floor" with thumbnail + zero node count), and the canvas continuously scrolls page-by-page in document order.
- **Given** an iPhone HEIC photo is uploaded, **when** the walkthrough tab opens, **then** the HEIC renders correctly within ~2 s of the tab opening, the original HEIC is preserved unchanged in Supabase Storage, and the HEIC decoder code is **NOT** in the main JavaScript bundle (verified by build output / Lighthouse).
- **Given** an open walkthrough tab and the user clicks the title, **when** they edit the name and blur the input, **then** the new name auto-saves (no Save button), the top-bar meta updates "Saved Xm ago" → "Saved just now", and a refresh of the page persists the change.
- **Given** the user has 3 walkthrough tabs + the Home tab open, **when** they close the browser and reopen the app, **then** they are prompted ("Reopen the tabs you had open, or start fresh with just Home?") and the chosen behavior takes effect.
- **Given** the user clicks a walkthrough on the Home tab that's already open in another tab, **when** the click is processed, **then** the existing tab is focused (no duplicate tab is created).
- **Given** the user clicks the Share button on a walkthrough tab, **when** the modal opens, **then** they can invite a viewer by email AND copy a read-only link, both of which persist via the existing Server Actions.
- **Given** an upload mid-stream when the network drops, **when** the failure surfaces, **then** an inline banner appears at the upload site with the specific reason and a Retry button (no silent failure, no surprise redirect).
- **Given** a file > 100 MB is selected, **when** pre-upload validation runs, **then** the file is rejected before any network request with a "File too large — 100 MB max" message.
- **Given** the user clicks Done or a back arrow, **when** they look in the new viewer, **then** **neither control exists** — they navigate via tabs.

## DO NOT CHANGE

- `apps/web/src/utils/supabase/middleware.ts`, `apps/web/src/proxy.ts` — Next 16 session-refresh path. Off-limits (carried forward from Phase 1).
- `apps/mobile/**` — Mobile is unchanged this phase. Phase 4 owns the mobile canvas rebuild and explicitly confirms NO tabs on mobile.
- `packages/shared/src/coords.ts`, `packages/shared/src/outbox.ts`, `packages/shared/src/__snapshots__/coords.test.ts.snap` — Locked Phase 1 contracts. Phase 2 consumes; do not modify or regenerate.
- ~~`supabase/migrations/`~~ — *Waived for FMT-02 — see Plan 02-01.* No OTHER schema changes in Phase 2 beyond `20260426000000_extend_floor_assets_format_heic.sql`. The `version` column backfill + `(50,50)` zero-out is CONC-04 in Phase 6. Brownfield orphan cleanup is deferred (see Deferred).
- `apps/mobile/src/features/capture/CaptureScreen.tsx` — Phase 4. Phase 2 does not touch mobile capture even though this milestone "feels" like it should.
- `.planning/phases/01-foundations-spikes/**` — Phase 1 closeout artifacts (RECONCILIATION.md, summaries, spike-results). Read-only inputs to Phase 2.

## Waivers

- **2026-04-25 — HEIC migration waiver (FMT-02).** User approved a one-file, two-line schema change in Phase 2 that extends `floor_assets.format` CHECK constraint to include `'heic'`. File: `supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql`. Scope: this migration only — no other schema changes are authorized in Phase 2. Recorded by Plan 02-01.

---

*Phase: 02-web-viewer-shell-format-support*
*Context gathered: 2026-04-25*
