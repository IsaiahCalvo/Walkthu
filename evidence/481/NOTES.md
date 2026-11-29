# Walkthu #481: [Tester] Walkthru: Measure Angle uses the first click as the vertex, not the middle click

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/481
State when backfilled: open

## Steps taken

1. Open https://walkthru.tools/try (Try it with no account). Do not sign in.
2. Load a local made-up 2-sheet PDF (this pass: pass237-madeup-2sheet.pdf, kept on this device only).
3. Open Measure tools and choose Angle.
4. Click three points that should make a right angle if the middle click is the corner: left (about 300,450), then middle (about 450,450), then up (about 450,370).
5. Read the degree label and which click is drawn as the corner.

## What went wrong

The live tool finished after three clicks and labeled **28.1°**. The first click was drawn as the corner (a V from the left point, not an L from the middle point). 28.1° is the angle at the first click of that geometry, not the 90° angle at the middle click.

The mark was undone. Not the same as the stuck "Opening …" bar (#479) or the review-stamp name truncation (Lens).

Walkthru signed-out /try on walkthru.tools, Pass 246. Found by: Grok. Screenshot described, not uploaded (b-angle.webp).

## What it should do

Survey's Angle tool (and the #474 parity intent) uses three clicks with the corner in the middle. Those clicks should read 90.0°, with the vertex at the second click.

Survey is explicit about this: the `measure-angle` flag says "click three points, the corner in the middle," and `src/utils/measure/measureScale.js` does `const [a, v, b] = world` then `measureAngleDegrees(a, v, b)` (angle at `v`).

Walkthru's ported helpers match that intent: `apps/web/src/lib/measure/measure-scale.ts` uses the same `[a, v, b]` order, `measure-tool.ts` calls `measureAngleDegrees(pts[0], pts[1], pts[2])`, and `tool-parity-wave2.test.tsx` expects 90.0° when the middle click is the corner.

## Files

- `pass237-madeup-2sheet.pdf`
- `b-angle.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
