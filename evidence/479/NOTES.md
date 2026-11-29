# Walkthu #479: [Tester] Walkthru: "Opening …" progress bar stays over the plan after the sheets have loaded

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/479
State when backfilled: open

## Steps taken

1. Open https://walkthru.tools/try (Try it with no account). Do not sign in.
2. Load a local made-up 2-sheet PDF (this pass: pass237-madeup-2sheet.pdf, kept on this device only).
3. Wait until both sheets are visible on the plan (here: MADE-UP TEST SHEET T-01 and T-02, page chip "1 / 2").
4. Look at the middle of the plan, between the two sheets.

## What went wrong

Both sheets were already drawn, the viewer chrome was up (Files, Start, tool dock, page chip), and the thin "Opening pass237-madeup-2sheet…" bar and caption stayed over the plan the whole time, sitting between T-01 and T-02.

This is not a style preference. `QuietLoading` / `openingLabel` from #477 (KAL-850) is meant for the file-opening wait: a thin bar over "Opening <name>…", faded in after 300ms, and then gone when opening finishes (`apps/web/src/components/skeleton/quiet-loading.tsx`). `WalkthroughLoading` uses that for the placeholder shell. The live /try viewer here already had the sheets on screen, so the overlay was not dismissed.

Not the same as the Calligraphy "Dynamic width" label clip (Lens). No existing issue turned up for a stuck Opening bar.

Walkthru signed-out /try on walkthru.tools, Pass 245. Found by: Grok. Screenshot described, not uploaded (b-411.webp).

## What it should do

The "Opening <name>…" progress bar goes away once the sheets have painted, so the plan is clear.

## Files

- `pass237-madeup-2sheet.pdf`
- `b-411.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
