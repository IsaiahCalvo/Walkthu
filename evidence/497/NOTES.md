# Walkthu #497: [Tester] Walkthru: shapes can't be selected on Nightly (I-beam over marks)

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/497
State when backfilled: closed

## Steps taken

1. Open https://walkthu-nightly.vercel.app/try. Do not sign in.
2. Open an on-device made-up PDF (this pass: Pass254 Alpine Learning plan, then a second file, Pass265 Café & Co #2).
3. In the top row, choose Shapes and drag a new rectangle (and, on the first file, a new ellipse), 2 pt red.
4. Click the top-row arrow (the select tool) so it is highlighted, then press Escape.
5. Click the rectangle's edge, then click inside it, then drag a selection box around it.
6. Right-click the rectangle's edge.
7. Repeat the same select steps on https://walkthru.tools/try (Stable, same SHA `685b7c3`) with a made-up on-device PDF.

## What went wrong

On Nightly /try (`685b7c3`, bundle `index-q4k1AzR-.js`), shapes cannot be selected, whether freshly drawn or already on the plan, on two files. Clicking the edge or inside and dragging a box all fail: no handles, no mark bar. The cursor is an I-beam over the marks. Right-click opens the page menu (Paste here / Insert / Duplicate / Rotate / Delete page), not the mark menu. Undo still works (two Undos removed the new ellipse and rectangle). There is no separate "Select text" tool in the top row or dock. The dashed-box icon in the top row did not change this.

On Stable (https://walkthru.tools/try, same `685b7c3`, file pass237-madeup-2sheet) a new rectangle selected on the first click on the edge (8 handles, rotate knob, mark bar).

This is not #489 (that issue starts from a mark that is already selected; it was about right-click and ⋮ on a selected mark). It is not #496 (at 390 a mark could still be selected and showed handles). Pass 283 on this same Nightly SHA could still select a mark at desktop, so this is not explained by a SHA difference — Stable and Nightly share the code except the release channel.

Likely cause, from `685b7c3` (not confirmed in the session): the select tool has three persisted modes in `lastSelectMode` — Rectangle Select (V), Lasso (Alt+V), and Text Select (Shift+V). When the arrow is active and the mode is `text`, `textSelect` turns on the PDF text-selection layer (`[data-pdf-text-selection-layer]`), which would show an I-beam, eat clicks so shapes never select, and leave right-click as the page menu. Escape in that mode only clears a text range; it does not switch back to Rectangle Select. That preference is per origin, which would fit Nightly vs Stable on the same SHA. A leftover Text Select mode on the Nightly origin is more likely than a missing channel flag (Text Select is not itself listed in `FEATURE_FLAGS`).

All test marks were removed with Undo.

Walkthru Nightly signed-out /try, SHA `685b7c3`. Pass 298, about 5:50–5:55 PM ET (America/New_York), Nov 28 2026. Screenshots saved locally, not uploaded: wt-fresh-rect-ellipse-drawn, wt-fresh-rect-edge-no-select, wt-fresh-rect-inside-no-select, wt-fresh-box-select-nothing, wt-fresh-rightclick-page-menu, wt-fresh-ellipse-edge-no-select, wt-fresh-undo-removed-both, wt-scope-nightly-arrow-picked, wt-scope-nightly-cafe-rect-no-select, wt-scope-stable-rect-selected. Found by: Grok.

## What it should do

The select tool picks up the shape on the first click (handles, rotate knob, and the mark bar), the same way it does on Stable and the same way it did on this Nightly SHA in Pass 283.

## Files

- `wt-fresh-rect-edge-no-select.webp`
- `wt-fresh-rect-inside-no-select.webp`
- `wt-fresh-box-select-nothing.webp`
- `wt-fresh-rightclick-page-menu.webp`
- `wt-fresh-ellipse-edge-no-select.webp`
- `wt-fresh-undo-removed-both.webp`
- `wt-scope-nightly-arrow-picked.webp`
- `wt-scope-nightly-cafe-rect-no-select.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
