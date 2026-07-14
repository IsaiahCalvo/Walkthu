# KAL-350 cold client bundle audit

Date: 2026-07-13

## Outcome

Cold Home, auth, public-share shell, and first-viewer shell no longer ship PDF.js, TipTap, or the template editor in their route-entry JavaScript. Home defers uncached PDF thumbnails until pointer intent and Templates until the user opens Templates. Viewer data, viewer code, and PDF code remain staged behind the truthful loading shell.

## Browser measurement

Measured with the optimized production server on port 3500, real authenticated data, Chrome CDP cache disabled, and V8 precise coverage. Each cold-route sample waits two seconds after `load`. “Executed offsets” are V8 source offsets, not compressed transfer bytes. Initial versus deferred requests are separated by their CDP request timestamps.

| Route | Before transferred | After transferred | Before executed offsets | After executed offsets | After request split |
| --- | ---: | ---: | ---: | ---: | --- |
| Authenticated Home | 607,105 B / 14 scripts | 198,430 B / 12 scripts | 345,740 | 209,879 | all 198,430 B at navigation |
| Public `/auth` | 418,821 B / 11 scripts | 158,197 B / 10 scripts | 175,070 | 174,890 | all 158,197 B at navigation |
| Direct first viewer | 563,092 B / 14 scripts | 409,740 B / 16 scripts | 354,805 | 317,047 | 167,136 B shell at navigation; 242,604 B viewer/PDF at 960–1,043 ms |
| Valid public share | 561,838 B / 13 scripts | 399,290 B / 15 scripts | 322,898 | 292,623 | 156,070 B shell at navigation; 243,220 B viewer/PDF at 120–175 ms |

Home transferred 67% less JavaScript; auth 62% less. Viewer and public share still load the viewer after their immediate shell because displaying the floor plan is the requested interaction. Their cold total fell 27% and 29%, respectively.

No after-state Home or auth script contained the audited PDF, TipTap, or template-editor markers. The viewer/share deferred set contains PDF.js as expected. TipTap implementation code did not load during cold viewer/share startup; only the lightweight editor boundary and shared style constants were present.

## Interaction boundaries

- Uncached Home PDF cards made no PDF request on cold load. Pointer intent then transferred 133,475 B across the thumbnail loader and PDF chunks.
- Templates transferred 32,514 B only after selecting Templates. Switching Index → Templates again made zero script requests and preserved the same mounted DOM tree.
- Fresh Home → Package 2 painted `data-loading="true"` in 12.9 ms and the full viewer in 1,087 ms. This was measured with an in-page `requestAnimationFrame` probe; the browser automation click wrapper waits through network activity and incorrectly reports roughly three seconds for the click call itself.
- Cached viewer → Home → viewer reactivation painted in 6.6 ms, preserved the mounted viewer DOM identity, and made zero `/details` requests.
- A revoked public share returned 404. An unauthenticated viewer request rendered the sign-in gate. A valid public share rendered read-only data before its temporary link was revoked.

The local signed asset URL currently resolves against `localhost` and returns 404, so a meaningful first-PDF-canvas timing requires the deployment preview/production asset path. KAL-350 should not be closed until that preview check confirms the first canvas and preserves the immediate shell result.

## Automated regression gate

`npm run verify` now runs a tested production-build auditor after `next build`. It reads each route’s client-reference and loadable manifests, sizes route-entry JavaScript, reports the manifest-declared loadable subset separately, and fails when route entries contain PDF, TipTap, or template-editor markers. Manual `import()` chunks are not exhaustively listed by Next’s loadable manifest, so the CLI deliberately does not call that subset all deferred JavaScript.

| Route entry | Baseline gzip | Budget | Headroom |
| --- | ---: | ---: | ---: |
| Home | 180 KiB | 220,000 B | about 19% |
| Auth | 151 KiB | 185,000 B | about 20% |
| Public share shell | 148 KiB | 180,000 B | about 19% |
| First viewer shell | 150 KiB | 185,000 B | about 20% |

The build manifest cannot prove whether every conditional dynamic boundary rendered in a particular session. Browser CDP measurements above therefore remain the source of truth for transferred/executed JavaScript; the build gate catches route-entry regressions on every verification run.
