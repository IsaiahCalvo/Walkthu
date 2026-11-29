# Walkthu #488: [Tester] Walkthru: a single click with the Text tool creates no text box

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/488
State when backfilled: open

## Steps taken

1. Open https://walkthru.tools/try (Try it with no account). Do not sign in.
2. Open a local made-up PDF (this pass: Pass254 Alpine Learning plan, kept on this device only).
3. Open Text tools and choose the Text tool.
4. Click once on the plan (here: inside a room) and type. Do not drag.
5. Then drag a box with the same Text tool and type (here: “Pass264 test”).
6. Repeat steps 1–5 on https://walkthu-nightly.vercel.app/try with the same PDF.

## What went wrong

A single click created nothing on either build. Typed text went nowhere. Only a drag created the box, and there was no hint to drag. The same on Stable and Nightly.

This is not #486 (click-away discards typed text). #486’s steps start with a click that already opens a “Type text…” box; here the click never creates a box. It is not in the guide’s Known non-issues. Screenshots described, not uploaded (walkthru-stable-all-marks.webp, walkthru-nightly-all-marks.webp show the dragged “Pass264 test” box).

Walkthru signed-out /try, Pass 264. Found by: Grok.

## What it should do

A single click places a text box at the click point (common PDF-tool behaviour, and the same as #486 step 4, which still describes a click opening a “Type text…” box). If a drag is required, the tool should hint to drag.

## Files

- `walkthru-stable-all-marks.webp`
- `walkthru-nightly-all-marks.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
