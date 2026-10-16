# Page linking in the actual WalkthroughViewer

Implementation source: `19cae6b25ccff06b86efa95c9cddbf55b59f97bd`.
Parent: `ab34dcd155e096a8677ff8885912bb4bce1fff19`.

The actual viewer now exposes Link immediately after Pin and uses its real PDF
and image sheet identities. The previously selected focus/picker design is
reused. Entering Link keeps the original canvas and selected pin DOM mounted,
fades/inerts it, and displays an independent read-only raster preview. Local
page navigation, reciprocal linking, explicit replacement review and unlinking
do not navigate or annotate the original canvas. Exiting restores its live
transform, zoom mode and captured native scroll chain. Other tool selection,
Escape, readonly/inactive state and asset-revision changes exit the mode.

## Scope and boundaries

- Link state lives in one mounted viewer's React state. It survives Done/reopen,
  but does not survive unmount or reload and is **not saved to a server**. The UI
  labels this “Session links”. No schema, RLS, auth, backend or billing changed.
- Real `SheetEntry` keys retain upload/floor ID, zero-based page index and active
  asset revision. Asset replacement invalidates both directions. Upload storage
  grouping is never interpreted as a physical floor; without an explicit
  physical mapping these links stay pending.
- The host imports no positioning engine or physical-fix action. Browsing,
  annotating and equipment node placement remain separate from physical pose.
  Annotation keyboard ownership is suspended while linking; audio stays mounted
  and independent. Existing pin popups are hidden and retained, not dismissed.
- PDF previews render the requested page using the installed PDF.js, with a
  1,600-pixel longest edge (180 for thumbnails), at most two jobs concurrently.
  Canvases remain offscreen and never call the viewer PDF registration API.
  Documents are reused by URL inside the short focus session and destroyed on
  teardown after cancellation continuations settle. Thumbnail requests start
  only when their rows intersect the viewport.
- PNG/JPEG/WebP use actual supplied URLs and source aspect ratios. Loading and
  failure states are explicit. HEIC preview is unavailable in this initial
  adapter; the original viewer still owns its existing HEIC path. Previews show
  the source asset, without live Walkthu node/stroke overlays.
- A pending production page jump is aborted on entry. Normal viewer DOM, source
  selection and annotation state are retained while focus navigation is local.
  No alternate global tool ID, keyboard mapping or viewer-session schema was added.
- No Expo Go publication, QR change, customer file, private recording, account
  credential or paid service was used.

## Executed checks

From `apps/web`, with the existing monorepo dependencies:

```sh
npm exec -- vitest run --maxWorkers=1 src/components/viewer/page-links \
  src/components/viewer/walkthrough-viewer.smoke.test.tsx \
  src/components/viewer/use-viewer-page-navigation.test.tsx \
  src/components/viewer/viewer-toolbar-layout.test.tsx \
  src/components/viewer/viewer-toolbar-readonly.test.tsx
npm exec -- tsc --noEmit --pretty false
```

**51 focused checks pass across eight files**, including actual host integration,
selected pin retention, reciprocal pending links, native-scroll/transform
restoration, readonly/revision exit, exact PDF page selection, document reuse,
teardown cancellation and a document-ready/abort race. These tests use local
synthetic identities and a mocked PDF engine; actual PDF/image decoding is
verified separately in the browser. Scoped ESLint and web `tsc --noEmit` pass.
The lint portion of required `npm run verify:lint` also passes for shared and
web; its following duplicate verification was stopped after 82 shared tests
passed and the web suite started (exit 143). The earlier frozen-source full
verification attempt below records the observed PostgreSQL failures. Neither
whole verification command completed. Exact logs and
source/input/artifact hashes are preserved beside this report.

The auth-free development route `/dev/indoor-page-links/host` is unavailable in
production. It mounts the actual `WalkthroughViewer` with a local two-page PDF
and PNG, not the old mock-only focus demo. From the repository root:

```sh
WALKTHU_PLAYWRIGHT_MODULE=/workspace/Survey/node_modules/playwright \
node scripts/check-page-link-host-browser.cjs /tmp/walkthu-page-link-host-browser
```

`WALKTHU_PAGE_LINK_HOST_URL` overrides the default localhost port 3027. Use the
normal Next 16 Turbopack dev server from `apps/web`. Two complete final browser
runs pass at **1504×1046 and 390×844**, with zero page errors. Checks assert real
preview readiness, 28px visuals/44px hit targets, reciprocal pending links,
linked-page navigation, geometry inside both the focus root and actual viewer,
the same original page DOM/transform after exit, other-tool exit, readonly and
revision guards. The browser intercepts only the synthetic walkthrough's
annotation GET with an empty response; no login or backend write is performed.
This is Chromium evidence, not physical iPhone/Android/Surface qualification.

## Failures found and resolved or bounded

Actual integration exposed an ancestor-scroll bug the standalone demo did not:
programmatic picker focus could horizontally scroll the canvas shell by 380px
despite `overflow:hidden`. Picker focus now uses `preventScroll`; the shell uses
`overflow:clip` during Link, and exit restores captured native scroll positions.
Browser assertions now check the entire focus root against the actual viewport.

Rapid teardown also exposed a PDF worker termination error in earlier browser
attempts. The preview boundary now guards every asynchronous load continuation,
consumes abandoned promise rejections, cancels raster tasks and waits for job
cancellation continuations before destroying transports. The final two complete
runs have no page errors. This does not prove every renderer/worker timing race
is eliminated, and no normal PDF renderer lifecycle was rewritten.

The initial `--webpack` dev attempt fails in unchanged `pdfjs-dist/build/pdf.mjs`
before Link is clicked (`Object.defineProperty called on non-object`). The
successful browser runs use default Turbopack. This worktree's dependency
symlinks point outside its own directory, so browser verification temporarily
expanded **only the local dev** Turbopack root to `/workspace`; it was restored
byte-for-byte afterward and no Next configuration change is committed. A normal
checkout with local dependencies does not require that workaround.

Switching dev bundlers also left a malformed ignored `.next/dev/types/routes.d.ts`.
After stopping the owned server, route types were regenerated and the stale dev
copy replaced with that generated output before the final web typecheck. No
application type declarations were relaxed or excluded.

Required full `npm run verify` was attempted against the frozen source. It
passes 82 shared tests, then reports seven failed checks in the unchanged
12-test `walkthrough-authorization-postgres.test.ts` file. The owned process
group was confirmed and terminated at that point (exit 143), before the web
suite finished reporting. This is an observed partial result, not a completed
web-suite failure total. The complete web/mobile, build and bundle stages do
not complete. There is **no full-app verification pass** and the failures were
not independently reproduced on the base revision. The exact partial output
is preserved in `page-link-host/verify-incomplete.log`.

## Next integration work

Add authenticated durable page-link storage separately, with revision and
concurrent-edit checks. Add explicit physical-floor grouping without inferring
it from upload names. Qualify HEIC and very large documents, keyboard/screen
reader behavior, signed-URL expiration, worker teardown under prolonged load
and physical touch devices. No indoor positioning accuracy follows from this UI
integration.
