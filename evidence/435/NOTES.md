# Walkthu #435: [Tester] Walkthru: Download PDF draws Nodes as huge empty white boxes, with white pins and no symbol

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/435
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly.
2. Open a walk with Nodes that have categories and Building / Floor (here: Pass149 South Amboy QA; Node 1 Camera, Node 2 Door, Node 3 Intercom; East Building, First Floor).
3. Choose Share > Download PDF and open the file.

## What went wrong

The Nodes are in the PDF (this is not #369: names, categories, and Building/Floor text are present). But each Node renders as a large, mostly empty white rectangle with tiny label text in the top-left corner. There is no visible Node symbol, and Node 1 has no camera view cone. The plan’s own markers (D-E1-0x, C-E1-01, SV-E1-01) look normal.

This is not an intended placeholder for symbol-less Nodes. The file has 3 `/Circle` annotations (`node-pin-*`) and 3 `/FreeText` labels (`node-label-*`). The circles are baked with stroke and fill `[1, 1, 1]` (white appearance streams), so the pins are nearly invisible against the plan. The labels are page-percent boxes: about 343–377 × 83 pt on this 2592×1728 pt (ARCH D) sheet, with `/Helv 7.5 Tf` and no appearance stream, so viewers paint 7.5 pt text in the corner of a huge white fill. `mapFloorNodesToExportAnnotations` sizes the box as a fraction of the page (`widthPct = clamp(0.035 + longestLine * 0.0065, 0.09, 0.32)`, `heightPct` 0.048 for two lines) while the font stays 10 CSS px. Equal `widthPct`/`heightPct` also makes the pins ellipses on a non-square sheet (about 45.6 × 30.9 pt here). The writer falls back to black for an unparsable color, so the white pins mean a white color was supplied; the snapshot prefers `node_types.fill_color` over `color`, which would bake white if the category fill is white and the visible hue is in `color`.

The camera view cone is not implemented in the export (pin + label only). That is a scope gap, not the cause of the empty boxes.

Walkthru Nightly `77886d8` (ready 9:29:25 PM ET Nov 26; includes PR #392). Evidence was taken at about 9:31 PM ET (America/New_York). The app shows no build number. Confirmed with `pdftoppm` on `Pass149 South Amboy QA (annotated).pdf`. Screenshots described, not uploaded: `pdf-nodes.webp`, `pdf-nodes-zoom.webp`.

This is distinct from #369 (Nodes were omitted from the export entirely; that inclusion is now fixed).

## What it should do

Each Node on the PDF is a colored circle pin plus a compact label, as on the walk (and as PR #392 describes: “colored circle pins plus crisp FreeText label boxes”). A Camera node may also show its view cone, as it does in the app.

## Files

- `pdf-nodes.webp`
- `pdf-nodes-zoom.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
