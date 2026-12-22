# Survey's page engine (mirror)

Survey's pdf.js page engine: pages, pinch, pan, zoom, flick, bounce and the
sharp deep-zoom tile, the same code Survey runs (KAL-953). Walkthru's web
viewer uses it behind the Nightly flag `survey-page-engine`.

- `src/` is Survey's own `src/`, copied **byte for byte** from Survey's
  `src/components/PdfjsViewerContainer.jsx` and everything it imports, at the
  commit in `manifest.json`. Never edit these files here: change Survey, then
  sync.
- Six files in `src/` are Walkthru's **shims**, standing in for Survey's
  account, agent and flag plumbing (`manifest.json` → `shims`, with the names
  the engine reads from each): `src/agent/webmcp.js`,
  `src/utils/surveyAnalytics.js`, `src/featureFlags.js` (Survey's flags the
  engine reads, pinned for Walkthru), `src/services/annotationSpotlight.js`,
  `src/viewerShared.js`, `src/components/Tooltip.jsx` (hands back `data-tip`
  props for Walkthru's one tooltip).
- Survey's colour picker, quick colour discs and dismiss rules come the same
  way. They read Survey's colour names (`--surface-2`, `--text-1`, ...), which
  `src/app/globals.css` maps onto Walkthru's own.
- `.d.ts` files beside Survey's files are Walkthru's types for them
  (`manifest.json` → `types`).
- `index.js`, `index.d.ts` and `walkthru-engine.css` are Walkthru's door and
  styles. Walkthru's glue is `src/components/viewer/survey-engine/`.

## Updating

A nightly job (`.github/workflows/survey-engine-sync.yml`, KAL-966) copies
Survey's `main` in, runs `npm run verify:lint`, and opens a pull request from
`sync/survey-engine` when the copy changed. Run it by hand from the Actions tab
for an urgent Survey fix. To copy by hand instead:

From the Walkthru root, with Survey checked out beside it:

```
node scripts/sync-survey-viewer.mjs ../survey            # copy, rewrite manifest
node scripts/sync-survey-viewer.mjs --check ../survey    # what Survey changed since
node scripts/sync-survey-viewer.mjs --verify-only        # CI (npm run test:scripts)
```

The sync stops when Survey's engine starts importing a new package, or
Survey plumbing (database, agent, live editing, flags, viewer state) with no
shim: write the shim here first, then sync again. A new Survey flag read by
the engine must be pinned in `src/featureFlags.js`.

pdf.js: the engine imports `pdfjs-dist` (6.4.299). react-pdf, used by the
viewer when the flag is off, keeps its own 5.4.296 through the
`pdfjs-dist-v5` alias.
