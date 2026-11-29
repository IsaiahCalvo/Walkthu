# Walkthu #417: [Tester] Walkthru: Opening a walk with a plan can show “This walkthrough is empty” and invite deleting it

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/417
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly (https://walkthu-nightly.vercel.app).
2. Have more than one walk open as in-app tabs. Here, Pass151 South Amboy East 2 was already open, and Pass149 South Amboy QA (1 plan, 3 nodes) was in the tab strip.
3. Switch to Pass149 from its in-app tab. Do not click Add plan, and do not delete the walk.
4. If the empty-state card appears and stays, reload (F5).

## What went wrong

The toolbar appeared, and about 2.5 s later the canvas still showed the card “This walkthrough is empty / Add a floor plan to get started, or delete this walkthrough from Home” with an Add plan button. It was still showing that during Send to Plot (~2:02:46–2:02:48 PM ET, America/New_York). The Home list card and the downloaded .kvjob both had 1 plan and 3 nodes, so nothing was actually deleted. One F5 painted the plan and all 3 nodes. Add plan was not clicked.

This is not the Pass 155 / 156 first-open blank: that was an empty/dark plan area with no empty-state card, and it painted on its own in 2–3 s without F5. It is also not #395 (a brief empty Audio tab on a Node) or #382 (a brief “Create a template to get started” flash).

On Nightly `e57044c`, `WalkthroughViewer` sets `isEmpty` from `initialData.floors.length === 0` and then renders `WalkthroughViewerEmptyState`, whose copy tells the user to delete the walk from Home. `getWalkthroughDetails` still returns HTTP 200 when the floors query fails: it logs `floorsErr`, then uses `(floors) ?? []`, so a failed read is stored as an empty walk. Once that payload is in the in-app tab registry, `warmWalkthrough` will not fetch again (`viewerRegistry.has(id)`), `mergeWalkthroughPayload` does not replace floors when later “full” details arrive, and `replaceWalkthroughContent` keeps `existing.floors` on purpose. A full F5 remounts the tab shell and loads a fresh payload, which matches what fixed it here.

Around the open itself (2:01–2:04 PM ET) GET `/rest/v1/floors` and `/nodes` were 200; there were no 5xx on those paths in that window. A stale tab payload from the earlier Data 5xx burst (1:52:08–2:00:21 PM ET) is a plausible trigger; the empty card then stayed until F5 because the registry does not refresh empty floors.

Walkthru Nightly `e57044c` (the app shows no build number). Tested Nov 26 2026, about 2:02–2:04 PM ET (America/New_York), on Pass149 South Amboy QA. Screenshots described, not uploaded: `pass149-empty.webp` (in-app tab “Pass149 South Am…” selected, toolbar and Start visible, centered card with the empty-state heading, body copy, and Add plan) and `pass149-after-f5.webp` (same walk after F5, plan and 3 nodes painted).

## What it should do

The walk shows its floor plan and nodes. If floors have not loaded yet, or a floors request fails, the viewer shows a loading or error state — not a message that the walk is empty and can be deleted from Home.

## Files

- `pass149-empty.webp`
- `pass149-after-f5.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
