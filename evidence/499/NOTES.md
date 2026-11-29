# Walkthu #499: [Tester] Walkthru: selected text shows 0.8 pt instead of its 16 pt size

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/499
State when backfilled: closed

## Steps taken

1. Open https://walkthu-nightly.vercel.app/try. Do not sign in.
2. Open an on-device made-up PDF (this pass: Pass254 Alpine Learning plan).
3. Choose the Text tool. Confirm the toolbar shows Helvetica / 16 pt.
4. Click the plan, type a short made-up word, and click away to commit.
5. Switch to the Select tool (the arrow) and click the new text mark.
6. Look at the font-size field in the toolbar. Change the zoom (this pass: 74% → 89% → 107%) and look again.
7. Open the size dropdown and pick 16. Then Undo.
8. Repeat steps 1–7 on https://walkthru.tools/try (Stable, signed out).

## What went wrong

The text renders at a normal ~16 pt size (same as neighbouring older text). Once it is selected, the toolbar font-size field shows **0.8 pt** (0.8 = 16 × 0.05). The inspector only shows X / Y / W / H / Turn; the mark bar has no size value. The 0.8 pt readout stays the same at every zoom; the glyphs on the page scale normally with zoom. Opening the dropdown (presets 8…72) still shows 0.8 in the field; picking 16 changes the field to 16 pt with no visible change to the glyphs (the selection frame height changes slightly). Undo returns the field to 0.8 pt.

The same thing happens on Stable /try at the same SHA `a064b02`, so this is not Nightly-only. It is a wrong readout: users cannot tell the real size, and editing the field could jump the stored size.

This is not #488, #486, or #491 (those are about creating or focusing a text box, not the size field after select).

Likely cause, from `a064b02` (not confirmed in the session): mark sizes are stored in page pixels, and the bar converts them with `pagePxToPt` (`PT_PER_PAGE_PX = 0.75`, “1 px = 0.75 pt, the exported PDF’s rule”) in `markup-units.ts` / `WidthPill`. The Text tool’s default `widthPx` is 21.333 (16 / 0.75), so the tool bar correctly shows 16 pt while you are creating the mark. After select, 0.8 pt is `pagePxToPt(21.333 × 0.05)` — 16 × 0.05. The selected-text readout is likely running that page-px→pt conversion on a font size that is already 1/20 of the tool’s page-px value, or applying an extra 0.05 scale. Picking 16 from the dropdown then writes a 16 pt value, which is why the field changes but the glyphs do not.

All test marks were removed with Undo.

Walkthru Nightly and Stable signed-out /try, SHA `a064b02`. Pass 303 follow-up (p303b), about 7:20–7:32 PM ET (America/New_York), Nov 28 2026. Screenshots saved locally, not uploaded: /workspace/pass303/p303b-*.webp. Found by: Grok.

## What it should do

After the text is selected, the font-size field still shows 16 pt, the size it was created at. Editing the field should not be needed to “fix” a size that already looks like 16 pt.

## Files

- `p303b-rect1.webp`
- `p303b-nightly-selected-0.8pt.webp`
- `p303b-text-typed-16pt.webp`
- `p303b-rect3-after-arrow.webp`
- `p303b-stable-selected-0.8pt.webp`
- `p303b-nightly-after-set16.webp`
- `p303b-nightly-107pct-0.8pt.webp`
- `p303b-nightly-undo-clean.webp`
- `p303b-rect2-after-ellipse.webp`
- `11-rect-selected.webp`
- `07-text-committed.webp`
- `03-ellipse-from-rect-drag.webp`
- `09-line-moved.webp`
- `01-file-open.webp`
- `08-mark-menu-line.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
