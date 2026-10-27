# Live iPad Safari eraser checks

October 27, 2026. iPad Air 11-inch M4 simulator, iPadOS 26.5 Safari.
Used the dedicated QA account and its synthetic PDF on https://walkthru.tools.
All drawing and erasing used trusted native touch input. No customer documents
or personal browser sessions were used.

## Findings on the previous live release

- Notes partial erase faded only the hit section, with circle and trail visible.
- Notes full erase faded the entire mark, with circle and trail visible.
- Native release committed each erase; one Undo restored the mark.
- The canvas trail appeared, but its touch circle was deliberately hidden.
- Safari's SVG screen matrix omitted ancestor CSS zoom: a 1056-point-wide SVG
  painted 807.028 points wide, but its matrix reported a scale of 1. Drawing and
  erase hits therefore appeared away from the finger.

## Fix

Source commit c5b2ca956939db4dd55be28f73c3fb162764e035 normalizes the SVG matrix
against the painted bounds, retaining rotation and reflection. Drawing, erasing,
the trail, and cursor sizing share that mapping. Touch and pen input use a DOM
circle, which hides on release/cancel. Mouse input retains its circle cursor.
No schema, access policy, server action, or Notes engine change was needed.
Agent access remains browser-only because these are native pointer and paint
changes in a mounted editor.

## Native Notes pixel checks

The stroke ran from x=400 to x=800 at y=400 in the browser viewport. The eraser
crossed x=600. Pixel values below come from full simulator screenshots at 2x.

| State | Hit pixel RGB | Untouched pixel RGB |
| --- | --- | --- |
| Before | 216,238,224 | 216,238,224 |
| Partial preview, still held | 79,86,81 | 216,238,224 |
| Partial release | 20,21,20 | 216,238,224 |
| Full preview, still held | 79,86,81 | 79,85,81 |
| Full release | 20,21,20 | 20,20,20 |
| Undo full erase | 216,238,224 | 216,238,224 |

Notes showed a 24-point circle and a live trail during the native drag.

## Fixed live canvas results

Published production deployment `dpl_6fpVGkRHF2UscC4bop4xTZuuZddU` and verified
that `walkthru.tools` resolves to it. Reloaded actual Safari before testing.
A native stroke from (200,350) to (550,350) painted at x=200.023, y=350.026,
width=350.010, confirming that the Safari zoom offset is fixed.

| State | Hit pixel RGB | Untouched pixel RGB |
| --- | --- | --- |
| Before | 0,0,0 | 0,0,0 |
| Partial preview, still held | 178,178,178 | 0,0,0 |
| Partial release | 255,255,255 | 0,0,0 |
| Full preview, still held | 178,178,178 | 178,178,178 |
| Full release | No annotation remains | No annotation remains |

The full-mode check used a restored, uncut mark after the preceding save/Undo
finished. Both modes showed the live circle and trail. The canvas circle's
18.34-point diameter matches the page's painted eraser size at this zoom.
Release cleared both the circle and trail. One Undo restored the original mark.
No screenshot-only preview or synthetic DOM pointer event was used as proof.

## Verification and release

- On the supported Node 22 runtime, `VITEST_MAX_WORKERS=1 npm run verify:lint`
  passed: 3,098 web tests in 415 files, 134 shared tests, 172 mobile tests, Notes
  regressions, lint, type checks, production builds, and client bundle audit.
- The first run used the Mac's Node 26 and failed a storage-mocking test. That
  test and the new tests passed on Node 22, followed by the complete green run.
- The staged Vercel production build passed. All 1,997 uploaded source files
  match the commit; the CLI omitted only three Git ignore files.
- Before and after promotion, auth, safe-area CSS, production fixture 404,
  Notes engine assets, and agent discovery passed. Notes assets match local
  build bytes. The Notes engine was unchanged by this fix.
- Post-push email alerts and check annotations confirm GitHub verify/advisor
  jobs could not start because account billing or spending limits need attention.
- These are actual iPadOS Safari simulator results. Physical iPad results remain
  unverified.
