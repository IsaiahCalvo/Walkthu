# Page-link focus view and viewer boundary

Evaluation date: 2026-10-16 UTC (2026-10-15 America/New_York).
Evaluated UI and browser-check source: `c04dba8d3f8c0c3b4e969c0ee6b24e3c0d09c1e3`.
Parent feature source: `37a25b1dc565c15a2416e6f0c4b1b23976d53179`.

The selected revised Image 1 now has a reusable implementation behind the
existing development route. Link sits immediately after Pin in the actual
`ViewerToolbar`; entering focuses one page, fades the mounted document list,
and fits the page to the measured container. Four 28px visible circles retain
44px hit targets in ordinary containers. Selecting an edge opens a searchable
thumbnail list beside it, or a bottom sheet on narrow screens. Existing links
appear as muted directional captions. Occupied edges require explicit reciprocal
replacement review; navigation and reciprocal unlink remain separate commands.

This advances the tested adapter toward the viewer without activating it in the
production viewer shell. The demo uses synthetic pages and local session state.
There is no schema, RLS, server mutation, phone update or deployment in this slice.
The actual PDF focus/render lifecycle and durable link storage are still open.

## Implementation boundary

- `components/viewer/page-links/SheetPageLinkFocus` accepts actual `SheetEntry`
  identities, active asset revisions, and explicit nullable per-sheet physical
  floor mappings. Renderers and native page dimensions come from the host.
- `PageLinkFocusView` owns focus geometry, picker interactions and review. It
  never registers a duplicate PDF canvas and imports no pose, recorder, equipment
  node or annotation mutation code. The old dev adapter re-exports the moved
  adapter to preserve imports. Existing graph invariants remain authoritative.
- `ViewerToolbar.afterPin` is optional and absent from existing production
  callers. It is inside the editable toolbar guard. No global tool ID, keyboard
  shortcut or viewer session shape changes. Readonly leaf mounts also reject
  linking controls.
- A persistent measured root survives readonly/missing-page transitions.
  Asset replacement invalidates old relationships and resets staged selection.
  Review focus moves to its new action, so Escape remains within the component
  after the previous footer action unmounts. Escape returns focus to the opening
  edge, or exits the host mode. The host handles Escape from its toolbar too.
- The demo retains its document DOM and scroll position while hiding it with
  opacity, `aria-hidden` and `inert`. It snapshots the selected page rectangle
  before a 240ms fit transition; reduced motion disables transitions. Handler
  readiness gates prevent server-rendered buttons accepting an unhandled click.
- The demo has no annotation engine. Other tool selection exits Link and returns
  to Pan/Select; it does not mount the production annotation dock. This is not
  evidence that all production drawing tools work in this standalone route.
- `TemporaryScrollList` follows the inspected Survey pattern: a noninteractive
  5px overlay thumb, no track or reserved width, 600ms hold and 200ms fade. Inspected source: Survey
  `src/utils/overlayScrollbars.js`, checkout `1b8e49b64dc45fe792e4fc452739dd1f513c5e01`
  (file hash in validation manifest). There
  is no thumb without overflow. Resize/mutation observers and timers clean up.
  Reduced motion skips the fade. Notices remain available to assistive
  technology while a picker covers their normal visual position.

Physical floor and browsed sheet remain separate. Unknown physical grouping
keeps a relationship pending. Document directions are neither true north nor
metric registration. No page navigation changes a person's position or floor.
The fit uses source aspect ratio, not wall extraction or AI interpretation.

## Reproduce

Use installed monorepo dependencies. From `apps/web`, run the dev server with
your existing local public configuration, or these inert synthetic-route values:

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_ui_fixture \
node ../../node_modules/next/dist/bin/next dev --webpack --port 3016 --hostname 0.0.0.0
```

The fixture route is `http://localhost:3016/dev/indoor-page-links`, guarded out
of production. No customer assets or authenticated session are needed. The
existing actual toolbar imports still produce a libheif bundler warning; the
final tested browser flow has no page errors or browser console errors.

From `apps/web`:

```sh
npm exec -- vitest run --maxWorkers=1 src/components/viewer/page-links src/lib/indoor-page-links.test.ts src/components/dev/indoor-page-links src/components/viewer/viewer-toolbar-layout.test.tsx src/components/viewer/viewer-toolbar-readonly.test.tsx
npm exec -- eslint src/components/viewer/page-links src/components/viewer/viewer-toolbar.tsx src/components/dev/indoor-page-links/page-link-focus-demo.tsx src/components/dev/indoor-page-links/page-link-sheet-adapter.ts src/app/dev/indoor-page-links/page.tsx
npm run typecheck
```

From the repository root, with an existing free Playwright installation and
Chromium (the run used Survey's installed copy; no dependencies were added):

```sh
WALKTHU_PLAYWRIGHT_MODULE=/workspace/Survey/node_modules/playwright \
node scripts/check-page-link-focus-browser.cjs /tmp/walkthu-page-link-browser
```

`WALKTHU_PAGE_LINK_URL` optionally changes the local fixture URL. The script
writes synthetic screenshots and measured results to its output directory. It
asserts controls, connect/review/navigation, Escape/focus, temporary scrollbar,
restored scroll, other-tool exit, reduced motion and no horizontal overflow at
1280×890 and 390×844, plus a selected-state capture at 1504×1046. Responsive
Chromium is not a physical iPhone, iPad, Android or Surface qualification.

The aggregate `python scripts/run-indoor-checks.py --web` now includes these
viewer leaf and toolbar tests. The unchanged Python/public replay suites were
not rerun for this UI-only slice; the historical 226-core-check result remains
historical, not an additional result from this run.

## Actual verification and limits

**53 focused checks pass** across eight files, including 19 layout/scroll helper
checks and ten new focus/toolbar/revision workflow checks. A final default-worker
repeat and a single-worker repeat while the dev server was running hit the
existing prototype test's five-second timeout (52 passed/one timed out each).
After stopping only this task's verified local server, the final single-worker
repeat passes all 53 without changing assertions or timeouts. All three logs
are preserved. The local server was restarted for handoff. This is evidence of
a timing-sensitive test, not proof of a root cause. Scoped ESLint and web
typecheck pass. Final browser results and screenshots are in
`page-link-focus/`; `validation.json` records source/input/artifact SHA256s.
No private trace, coordinates, customer plan, Wi-Fi identifier or inbox record
was read or committed in this run.

The required `npm run verify` was attempted: all 82 shared tests passed, then
the unchanged `walkthrough-authorization-postgres.test.ts` reported five failed
tests out of 12. The owned verify process was stopped after those failures
(exit 143), so the whole web suite and downstream mobile, typecheck, build and
bundle stages did not finish. See the preserved log. Similar failures were
recorded previously, but this run does not prove their exact cause or equivalence
to a separately rerun baseline. There is no full-application verification pass.

Early browser iterations exposed missing footer focus after review and a
pre-hydration click; both were fixed and rechecked. An initial combined browser
attempt also timed out locating the mobile list after scrolling; its cause was
not established. An isolated mobile repeat and subsequent complete combined
runs passed. This is bounded interaction evidence, not proof against all races.

Two completed subagents had disjoint ownership: layout/scroll helpers (original
commit `8b3714e`, integrated as `d688d6d`) and independent read-only review. Review
identified lifecycle and mode-exit issues, which were corrected. Neither agent
is still running. Work was isolated from existing worktrees and the viewer-shell
hotspot was left untouched.

## Next executable task

Claim the production viewer-shell hotspot and add a host adapter that captures
the selected real PDF/image preview rectangle, renders an existing safe preview
without duplicate canvas registration, hides neighboring page presentation,
and restores scroll/zoom/selection on exit. Exercise PDF and image assets,
multi-page scrolling, readonly and revision replacement with synthetic local
fixtures. Reuse `SheetPageLinkFocus` and the optional after-Pin slot; do not
relocate physical pose or infer physical floor from document storage records.

Design durable authenticated link persistence separately with asset-revision
and concurrent-edit checks before enabling production mutation. Do not bundle a
schema/RLS change into the host visual integration. Carry-heading false-positive
qualification and speed/reversal magnetic comparisons remain independent active
backlog work; this UI slice adds no positioning accuracy evidence.
