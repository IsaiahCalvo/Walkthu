# Walkthu #496: [Tester] Walkthru: at 390, selecting a mark shows no mark bar, so the ⋮ menu can't be reached

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/496
State when backfilled: open

## Steps taken

1. Open https://walkthu-nightly.vercel.app/try. Do not sign in.
2. Set DevTools device mode to 390×844 (touch emulation).
3. Open a local made-up PDF (this pass: Pass265 Café & Co #2, kept on this device only).
4. Select a mark (this pass: a rectangle) so handles are showing.
5. Look for the floating mark bar and its ⋮ (More) button.
6. Long-press the selected mark (this pass: a 900 ms hold).

## What went wrong

Selecting the mark showed handles but no floating mark bar, so there was no ⋮ to test (489-390-selected-no-bar.webp). A right-click opened Chrome’s own page menu, which is expected under touch emulation (489-390-rightclick-browser-menu.webp). A long-press opened the full mark menu (paste/cut/copy/duplicate/delete, Copy format, Paste format, Lock, Arrange, Properties), and the mark stayed selected (489-390-longpress-menu.webp).

Hypothesis, from the developer: the 44px quick-bar swatches make `.selection-quick-bar` wider than 390px, which may push the bar off-screen or keep it from showing.

Walkthru Nightly signed-out /try `ced64ca` (PR #494). Pass 279, about 1:59–2:04 PM ET (America/New_York), Nov 28 2026. Screenshots described, not uploaded.

Note: after this was found, PR #495 (`685b7c3`) was merged as a follow-up that claims to clamp `.selection-quick-bar` and collapse the colour swatches below 640px. That SHA was not retested in this pass.

## What it should do

Selecting a mark at 390 shows the same floating mark bar as at desktop, including ⋮, so the mark menu can be opened from the bar. The mark stays selected.

## Files

- `489-390-selected-no-bar.webp`
- `489-390-rightclick-browser-menu.webp`
- `489-390-longpress-menu.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
