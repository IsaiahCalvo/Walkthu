# Walkthu #390: [Tester] Walkthru: At phone width, zoom + jumps the page counter while page 1 is still at the top

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/390
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly (https://walkthu-nightly.vercel.app) with the Grok tester login (`outside-tester-grok@example.com`).
2. Set the browser to iPhone 16 width (393×852). Use the mouse (desktop clicks), not touch emulation.
3. Open a walk with several pages (here: Pass28 Walk QA-edit, 4 pages). Confirm the page counter is 1/4 and that page 1 (“PASS20 FAKE - FIRST FLOOR”, with Node 1 and Node 2) is at the top.
4. Press the zoom + button once (here: 40% to 48%) and watch the page counter and the plan.

## What went wrong

The plan zoomed from 40% to 48%, and the zoom percent updated correctly. The page counter changed from 1/4 to 2/4 even though page 1 was still at the top: Node 1 and Node 2 (on the first floor) are still in the upper sheet, and “PASS20 FAKE - BASEMENT” is still the page below. The first-floor title is clipped after the zoom, but it is still page 1.

This is not #373 (the zoom percent itself was not stale). It is not #374 or #386 (those are about pan, which was not tested here).

Walkthru Nightly `e57044c` (the app shows no build number). Tested Nov 25 2026, about 10:24–10:32 PM ET (America/New_York). Screenshots described, not uploaded: `phone-plan.webp` (40%, 1/4, first floor at the top) and `phone-zoom.webp` (48%, 2/4, page 1 still at the top).

## What it should do

The page counter stays on 1/4 while page 1 is still at the top of the view. Zoom should not change which page the counter reports unless you have actually moved to the next page.

## Files

- `phone-plan.webp`
- `phone-zoom.webp`
- `phone-zoom-2.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
