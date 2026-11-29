# Walkthu #391: [Tester] Walkthru: Building, Wing and Floor can’t be saved on a blank page (“Invalid page.”)

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/391
State when backfilled: open

## Steps taken

1. Sign in to Walkthru Nightly (https://walkthu-nightly.vercel.app) with the Grok tester login (`outside-tester-grok@example.com`).
2. From Home, upload a one-page PDF and open the new walk.
3. In the Pages rail, open Page 1’s “…” menu and choose “Blank page below.” A Page 2 appears.
4. Open Page 2’s “…” menu and choose “Building, Wing, Floor…”.
5. Type a Building and a Floor (for example “Numbat Hall” and “Level 2”) and press Save.

## What went wrong

A red “Invalid page.” message appears under the fields. The dialog stays open and nothing is saved. Reopening the dialog after a reload still shows empty fields. The same dialog on Page 1 (the uploaded PDF) saved “Numbat Hall” / “Level 1”, and those values survived a reload.

Once, the first Save closed the dialog with no message and still did not persist. Later attempts showed the red “Invalid page.” error and left the dialog open.

This is not #351 (a new drawing version wiping Building/Floor on a page that already had them) and not #345 (uploading a new version onto a blank page replaced page 1’s drawing).

On Nightly `e57044c`, a page added with “Blank page below” is stored with a page index above 1,000,000 (`MAX_SOURCE_PAGE_INDEX` + 1 in `page-order.ts`). `savePageLocationAction` rejects any `pageIndex` greater than 1,000,000 and returns “Invalid page.”, so Building, Wing and Floor cannot be saved on a blank page.

Walkthru Nightly `e57044c` (the app shows no build number). Tested Nov 25 2026, about 10:39–10:52 PM ET (America/New_York), on a throwaway walk named Pass53 Walk Edit. Screenshot described, not uploaded: `invalid-page.webp` (Building, Wing and Floor dialog for “Page 2. Every node on this page carries these.”, red “Invalid page.” under the fields, Save still available, dialog still open; Pages rail shows the uploaded PDF as page 1 and the blank page as page 2).

## What it should do

The dialog closes and those values are saved on the blank page. They are still there after a reload. The same dialog already works on an uploaded PDF page.

## Files

- `invalid-page.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
