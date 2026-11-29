# Walkthu #437: [Tester] Walkthru: Escape does not close the Node card

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/437
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk that has at least one Node (here: Pass149 South Amboy QA).
2. Choose the Select tool and click a Node so its card opens (here: Node 2).
3. Press Escape once. Do not click the card's X.

## What went wrong

Escape did not close the Node 2 card. The card stayed open until a later Shift-click (as part of the #421 retest) closed it.

This is not #409 (Escape not dropping the Node tool). PR #410, which is in Walkthru Nightly `fa48118`, defers the tool-to-Select handler while `[data-testid="pin-popup"]` is mounted so the first Escape can close that overlay. `popup.tsx` has no Escape-to-close handler, and the Tag field's Escape only reverts or blurs the title. So the first Escape is swallowed and the card stays open.

Walkthru Nightly `fa48118` (PR #436, ready 10:08:51 PM ET Nov 26; includes #410). The app shows no build number.

Evidence (Pass 220, no secrets; screenshot described, not uploaded): after opening the Node 2 card, Escape left it on screen; Shift-click then showed "2 nodes selected" (`multi-select.webp`).

## What it should do

The first Escape closes the Node card. The Node stays picked. A second Escape would then drop an armed tool, if one is armed.

## Files

- `multi-select.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
