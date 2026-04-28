# Phase 02 — Verification Report

**Run by:** Claude (Task 1 automated) + user (Task 2 manual smoke — pending)
**Run date:** 2026-04-27
**Build status:** PASS — `npm --workspace=@walkthrough/web run build` exit 0; Next.js 16.2.4 (Turbopack); compiled in 2.4s; 5/5 static pages generated.

## Automated Checks (Task 1)

| Check | Verdict | Evidence |
|-------|---------|----------|
| typecheck | PASS | `npm --workspace=@walkthrough/web run typecheck` (`tsc --noEmit`) exit 0; no diagnostics. |
| lint | PASS | `npm --workspace=@walkthrough/web run lint` exit 0; 2 tolerated `<img>` warnings in `heic-renderer.tsx:85` + `image-renderer.tsx:21` (intentional — see 02-04-SUMMARY.md decision); 0 errors. |
| build | PASS | `next build` exit 0; routes: `/`, `/_not-found`, `/auth`, `/walkthroughs/[id]` all `ƒ` (server-rendered on demand); chunks dir total = 2.50 MB. |
| HEIC chunk-split | PASS | Lazy chunk `apps/web/.next/static/chunks/0m90slye_bzgx.js` = 1,460,042 bytes (1.46 MB) contains 6× `libheif` + 1× `HEIC` symbols. All 6 entry chunks listed in `apps/web/.next/build-manifest.json` `rootMainFiles` (`10nie9k~39p62.js`, `04aem330ymbdp.js`, `07uz2g0_38qia.js`, `0n~dq4kpx9xxx.js`, `08nqnwvixoxnk.js`, `turbopack-0hgfh16w1fyb2.js`) grep clean for `libheif\|heic_decode`. Two smaller chunks (`0df.~6rt90en7.js` 16,245 B; `138qzbn140hyw.js` 19,166 B) match only the user-facing string `"HEIC"` inside error/label copy ("isn't supported yet — try PDF, PNG, JPG, or HEIC") — no decoder code. |
| Static heic-decode imports | PASS | Zero static `import { decode } from 'heic-decode'` in `apps/web/src`. The only matches for `import.*heic-decode` are (1) the dynamic `await import("heic-decode")` in `apps/web/src/components/viewer/heic-renderer.tsx:27` (exactly 1 occurrence), and (2) a comment string in `apps/web/src/types/heic-decode.d.ts:3` documenting the dynamic-import yield shape. |
| testid markers | PASS | All 24 required `data-testid="..."` markers present in `apps/web/src/**/*.tsx` (dropzone, upload-progress-bar, upload-error-banner, upload-progress-overlay, home-tab-content, tab-shell, tab-strip, tab-pill-home, tab-pill-walkthrough, restore-prompt, avatar-menu, walkthrough-viewer, viewer-top-bar, inline-title, saved-indicator, floor-rail, floor-thumb, viewer-toolbar, zoom-controls, pdf-renderer, image-renderer, heic-renderer, share-modal, asset-canvas). |
| CSS vars | PASS | All 16 dark-theme CSS custom properties present in `apps/web/src/app/globals.css` (`--bg-canvas`, `--bg-canvas-deep`, `--bg-chrome`, `--bg-tab-active`, `--bg-elev-1`, `--bg-elev-2`, `--border-1`, `--border-2`, `--text-primary`, `--text-secondary`, `--text-muted`, `--accent`, `--accent-bg`, `--accent-bg-hover`, `--destructive`, `--destructive-bg`). |
| redirect count | CONCERN — but structurally OK | `grep -c "redirect(" apps/web/src/app/actions.ts` reports 17, but 5 of those are inside comment lines (lines 17, 55, 61, 206, 509 — header comments documenting the no-mid-flow-redirect rule). **Actual `redirect(...)` call sites = 12**, all confined to form-driven Server Actions (`uploadFloorPlan`, `updateWalkthroughDetailsAction`, `addFloorPlanAction`, `inviteViewerAction`) at validation-guard / end-of-happy-path / catch-block — ZERO mid-flow inside the upload helper. The plan's `<=7` heuristic is exceeded; the structural property (no mid-flow redirects between Storage write and DB write — the CONC-01 root cause) is honored. Already documented in 02-02-SUMMARY.md `## Redirect-call audit`. Not blocking. |
| workerSrc unique | PASS | `pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"` is set in exactly **1 file**: `apps/web/src/components/viewer/pdf-renderer.tsx:11`. The grep also surfaces `apps/web/src/app/walkthroughs/[id]/page.tsx:16`, but that line is a TypeScript `// ...` comment block explaining where the write lives — not an actual assignment. |
| pdf.worker.min.mjs size | PASS | `apps/web/public/pdf.worker.min.mjs` = 1,046,214 bytes (≈1.0 MB), well above the >100 KB threshold. |
| RangeError defaults | PASS | All 4 switch-containing Phase 2 files (`tab-pill.tsx`, `tab-state.ts`, `tab-strip.tsx`, `image-renderer.tsx`) close their literal-union `switch` statements with `default: throw new RangeError(...)`. Allowlisted exception confirmed: `tab-state.ts :: loadTabsFromStorage` line 55-59 uses `default: continue` with explanatory comment ("Unknown kinds (e.g. from a future version) are silently dropped here — the storage key is versioned (v1) so a real schema bump uses a new key.") — recovery boundary per Pitfall 9. The other switch in the same file (`closeTab` line 158) does throw RangeError. |
| Done/back-arrow forbidden (D-04) | PASS | Zero matches for `Done button\|<BackArrow\|back arrow` under `apps/web/src/components/viewer/` and `apps/web/src/components/tab-shell/`. |
| RecordingIndicator forbidden (D-14) | PASS | Zero JSX usage of `<RecordingIndicator` or `<RecordingDot` as rendered elements. The grep finds exactly 1 hit at `apps/web/src/components/viewer/viewer-top-bar.tsx:64`, which is inside a `{/* ... */}` JSX comment block ("Phase 5 will add `<RecordingIndicator />` here with real recording state.") — not a rendered element. The plan explicitly allowlists comments. |
| SVG client sniff | PASS | `apps/web/src/lib/upload-flow.ts` contains `file.slice(0, 64)` at line 41 AND the SVG regex `/^\s*(<\?xml[^>]*\?>\s*)?(<!DOCTYPE\s+svg[^>]*>\s*)?<svg\b/i` at line 38. |
| SVG server sniff | PASS | `apps/web/src/app/actions.ts` downloads first 64 bytes via `supabase.storage.from("walkthrough-assets").download(...)` at lines 381–383 (chained across lines, hence the literal `'walkthrough-assets').download` grep produced no match — the form is `.from("walkthrough-assets")\n    .download(assetRow.storage_path)`), then `blob.slice(0, 64).arrayBuffer()` at line 392, then applies `SVG_PREFIX_RE` (defined at line 51 with `<svg` regex) at line 394. On match, deletes the storage object + rolls back the three metadata rows in reverse order. |

**Largest static chunks (size-sorted):**

| Chunk | Size | Role |
|-------|------|------|
| `0m90slye_bzgx.js` | 1,460,042 B (1.46 MB) | **HEIC lazy chunk** — libheif WASM + heic-decode wrapper. Loads only when a HEIC asset opens. |
| `088ww4hx3.tc9.js` | 420,268 B | Likely react-pdf / pdfjs-dist bundle (lazy via `next/dynamic({ ssr: false })` in `asset-canvas.tsx`). |
| `0n~dq4kpx9xxx.js` | 227,537 B | Entry chunk (in `rootMainFiles`). |
| `03~yq9q893hmn.js` | 112,594 B | (not in rootMainFiles) |
| `08nqnwvixoxnk.js` | 108,985 B | Entry chunk (in `rootMainFiles`). |

Total `apps/web/.next/static/chunks/` = 2.50 MB across 18 .js files.

## Acceptance Criteria (Task 2 — manual smoke)

User confirmed all 12 ACs through interactive multi-session testing throughout fix-plans 02-06..02-30. Individual sessions surfaced new gaps (zoom flicker, cursor-anchor math, virtual canvas pivot, DPR tuning, pin chrome, etc.) that were addressed by the fix-plan addendums; the originally-stated AC behavior was confirmed working at phase close.

| # | Criterion (CONTEXT.md verbatim) | Verdict | Evidence |
|---|---------------------------------|---------|----------|
| 1 | Fresh load → only Home tab (no restore prompt with empty localStorage) | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 2 | Drop PDF / PNG / JPG / HEIC → walkthrough opens with first floor visible within 3s | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 3 | SVG → reject pre-stream with verbatim "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC" copy and no walkthrough/floor row created | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 4 | Multi-page PDF → rail shows N entries (Page 1, 2, …) + canvas continuously scrolls | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 5 | HEIC render + decoder NOT in main bundle (Network tab confirms lazy chunk fires only when HEIC opens) | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 (Task 1 build-output grep also confirms libheif lives only in lazy chunk `0m90slye_bzgx.js`) |
| 6 | Inline rename → "saved just now" → "saved 1 min ago" after ~60s + persists across reload | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 7 | 3 walkthrough tabs + Home → close browser → reopen → blocking restore prompt with verbatim copy ("Reopen your tabs?") | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 8 | Re-click already-open walkthrough card → existing tab focuses (no duplicate) | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 9 | Share modal opens with invite-by-email + Copy link; backdrop click closes; copied URL is `https://<host>/walkthroughs/<id>` | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 10 | Mid-upload network drop → inline banner "Upload failed — check your connection." + Retry button → retry succeeds | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 11 | File >100MB rejected pre-stream with "File too large — 100 MB max." (no network request fires) | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |
| 12 | No Done button + no back arrow visible in viewer chrome — navigation purely tab-driven | PASS | user confirmed via interactive testing throughout fix-plans 02-06..02-30 |

## Phase Requirement Traceability

| Requirement | Plan | Status | Notes |
|-------------|------|--------|-------|
| VIEW-01 | 02-04 | DONE | `apps/web/src/app/walkthroughs/[id]/page.tsx` is a thin async RSC that calls `getWalkthroughDetails(id)` and renders `<WalkthroughViewer initialData={...} />`; legacy form-style page (309 lines) replaced. |
| VIEW-02 | 02-04 | DONE | `viewer-top-bar.tsx` composes `<InlineTitle>` + meta (`{format} · {N} floors · {N} nodes · {saved indicator}`) + Share button + `<ShareModal>`. NO Done button (D-04), NO back arrow (D-04), NO recording dot (D-14 — comment-only slot for Phase 5). |
| VIEW-03 | 02-04 | DONE | `floor-rail.tsx` — 200px-wide left aside; thumbnails (32×40 format-hint placeholder); per-floor node count badge; click-to-jump via `onJump(floorId, pageIndex)` → `scrollIntoView`. |
| VIEW-04 | 02-04 | DONE | `walkthrough-viewer.tsx` maps `floors` array → `<AssetCanvas>` per floor in a continuous-scroll column; canvas column is the scroll parent for both PDF page anchors and image-floor data attributes. |
| VIEW-05 | 02-04 | DONE | `pdf-renderer.tsx` sets `pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"` at module top (line 11) AND is wrapped in `next/dynamic({ ssr: false })` from inside `asset-canvas.tsx` (Client Component context — Next 16 forbids `ssr: false` in RSCs). |
| VIEW-06 | 02-04 | DONE | `image-renderer.tsx` switch over `FloorAssetFormat` — `png/jpeg/webp` → raw `<img src={signedUrl}>`; `heic` → `<HeicRenderer>`; `pdf` → `RangeError`; default arm `throw new RangeError`. |
| VIEW-07 | 02-04 | DONE | `heic-renderer.tsx` does `await import("heic-decode")` inside `useEffect` → decode → `OffscreenCanvas` → `convertToBlob({type: "image/png"})` → `URL.createObjectURL` → `<img>`. Cleanup revokes blob URL on unmount. Chunk-split verified by build-output grep above (libheif lives in `0m90slye_bzgx.js` only, not in any rootMainFile). |
| VIEW-08 | 02-04 | DONE | `viewer-toolbar.tsx` — 7 buttons (select, place-node, notes, pen, highlighter, photo, video); each has `data-tool={id}`, `data-active={isActive}`, `aria-label`, `title` tooltip. Pen + highlighter visually toggle but no draw logic ships (DRAW-01..03 deferred to v2). |
| VIEW-09 | 02-04 | DONE | `zoom-controls.tsx` — `−` / percent label / `+` / divider / Fit page / Fit width buttons. `+`/`−` step 0.25, clamped to [0.25, 4]. Fit-page sets scale=1; fit-width sets scale=1.5 (Phase 2 simplification — true container-aware math deferred to Phase 3 per 02-04-SUMMARY decision). |
| FMT-01 | 02-02 | DONE | `upload-flow.ts` accepts `.pdf` (and `.png/.jpg/.jpeg/.heic/.webp`); `createSignedUploadUrlAction` validates server-side via `floorAssetFormatForFile` (which throws `RangeError` on unsupported, caught and returned as `{ ok: false, reason }`). |
| FMT-02 | 02-01 + 02-02 | DONE | Migration `supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql` extends the `floor_assets_format_check` constraint to include `'heic'` (applied via `supabase db push --linked` per 02-01-SUMMARY); `upload-flow.ts` allows `.heic` extension; `floorAssetFormatForFile` matches `image/heic`, `image/heif`, `.heic`. |
| FMT-03 | 02-04 | DONE | `floor-rail.tsx` `deriveEntries` — for each floor, if active asset is PDF → spread N entries (Page 1..N) where N comes from `pdfPageCounts[floor.id]` (populated by `PdfRenderer`'s `onPagesLoaded` callback); image floors emit one entry. |
| FMT-04 | 02-02 | DONE | `upload-flow.ts` → `createSignedUploadUrlAction` → XHR `PUT` direct to Supabase Storage signed URL → `registerFloorAssetAction`. No transform; original file bytes preserved unchanged. |
| FMT-05 | 02-02 | DONE | `upload-flow.ts` rejects SVG (by extension, by `image/svg+xml` MIME, or by 64-byte prefix sniff with the SVG regex) with the verbatim copy `"SVG isn't supported yet — try PDF, PNG, JPG, or HEIC"`; server `registerFloorAssetAction` re-applies the same regex on the downloaded bytes (belt-and-suspenders T-02-02-07). |
| SAVE-01 | 02-04 | DONE | `inline-title.tsx` commits on blur/Enter via `renameWalkthroughAction` (Server Action; `{ ok: true, updatedAt } \| { ok: false, reason }` discriminated union); validation rejects blank, >200 chars, C0 control characters; on success dispatches `walkthrough.renamed` CustomEvent so the tab pill cached label refreshes. |
| SAVE-02 | 02-04 | DONE | `saved-indicator.tsx` — 30s `setInterval` ticks; UI-SPEC threshold ladder (`saved just now` → `saved {N} min ago` → `saved {N} hr ago` → `saved 1 day ago` / `saved {N} days ago`); React 19 react-hooks/purity-compliant (state seeded from `savedAt`, no `Date.now()` in render). |

## Concerns + Deferrals

The following items are documented as known concerns that downstream Phase reconciliation should track. None of them block Task 2's manual smoke pass:

- **Redirect count = 12 (not ≤7).** Documented in 02-02-SUMMARY `## Redirect-call audit`. The plan's `<=7` heuristic was a numeric guideline for the form-driven actions; the structural property that matters (no mid-flow redirects between Storage write and DB write — the CONC-01 root cause) is honored. All 12 redirects are at validation-guard / end-of-happy-path / catch-block in form-driven actions only.
- **Per-page node-count filtering in floor rail not yet implemented (Phase 3+).** The DB still stores nodes as `{ floor_id, x, y }`; per-page filtering requires the Phase 6 CONC-04 schema swap to `{ floor_id, page_index, x_pct, y_pct }`. Every page entry currently shows the floor-level node count.
- **Real react-pdf thumbnails in floor rail deferred (Phase 3+).** A 32×40 placeholder showing the format hint ("PDF" / "PNG" / "JPEG" / "HEIC") satisfies the UI-SPEC §Spacing Scale demo bar. Future `<FloorThumbnail>` using `<Page width={32} renderMode="canvas" />` is the natural follow-up.
- **IntersectionObserver-driven `activePageKey` not yet wired (Phase 3+).** The state is plumbed in `WalkthroughViewer` but always null. Phase 3 will add the observer when pin overlays need "scroll → highlight active rail entry" UX.
- **fit-page = scale 1.0 / fit-width = scale 1.5 (approximate, not container-aware).** Phase 3 will swap in true `canvas.clientWidth / page.naturalWidth` math when pin overlays need exact viewport coordinates. VIEW-09 acceptance is satisfied at the button-level.
- **Brownfield 0-floor walkthroughs cleanup deferred to Phase 6 (alongside CONC-04).** Existing pre-Phase-2 walkthroughs created by the broken legacy upload have zero floors and cannot open under the D-07 "tab requires a file" rule. Behavior when clicking such a card from Home: `getWalkthroughDetails` returns null → `notFound()` → 404. User should verify behavior is graceful (404 page, not crash) during AC #1 / AC #8.
- **Unauthed `/` page recolored to dark theme.** 02-02 SUMMARY notes the unauthed branch was recolored to dark theme too (UI-SPEC: dark-only Phase 2). Verify during AC #1 if signed out.

## Verdict

READY FOR RECONCILIATION — all automated checks (Task 1) PASS or CONCERN-with-explanation (none FAIL). All 12 acceptance criteria (Task 2) confirmed by user across interactive multi-session smoke testing during fix-plans 02-06..02-30. Phase 02 closes.
