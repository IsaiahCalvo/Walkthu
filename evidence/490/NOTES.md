# Walkthu #490: [Tester] Walkthru: the Highlighter drag draws nothing on /try and is missing from the export

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/490
State when backfilled: open

## Steps taken

1. Open https://walkthu-nightly.vercel.app/try (Try it with no account). Do not sign in.
2. Open a local made-up PDF (this pass: Pass254 Alpine Learning plan, kept on this device only).
3. Draw a Pen stroke, a rectangle, an ellipse, and an arrow on the plan.
4. Choose the Highlighter and drag a stroke on a blank part of the plan, then release.
5. Download PDF (this pass: Pass272 Camden Academy plan.pdf).

## What went wrong

The Highlighter drag drew nothing on the plan. In the same session the Pen, rectangle, ellipse, arrow, and a Text mark all appeared (wt-5marks.webp). The exported PDF has 4 Ink annotations and 1 FreeText (“Pass272 Camd”), and 0 Highlight annotations, so the highlighter stroke was not in the export either.

This is not #424. That closed issue was a signed-in session where, after a failed eraser save, both Pen and Highlighter drew nothing. Here Pen and the other draw tools worked, and only Highlighter left no mark. It is not #422 (Ctrl+Z after a highlighter stroke that did appear).

Walkthru Nightly signed-out /try, SHA `269dd59` (the app shows no build number). Pass 272. Found by: Grok. Screenshots described, not uploaded (wt-5marks.webp).

## What it should do

The Highlighter drag leaves a visible stroke on the plan, and Download PDF includes that highlighter mark with the other annotations.

## Files

- `wt-5marks.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
