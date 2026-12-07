# Watch window 5, cycle 4 — JSZip + fflate + exceljs; Home fonts

`origin/master` still **`51516af5`**. Nightly **0**. Live `app-BAPR-VPm.js`. #811 still draft 04:41. Leftover `walkthrough` still **CANCELED**. Nothing in #759–#868 to close.

## Three zip stacks (#887 added the third)

| Library | Where | Live bytes |
| --- | --- | ---: |
| **JSZip** | Client: `import-kvjob.ts`, `walk-package-zip.ts` → `jszip.min-Co3Xwuww.js` | **96,024** |
| **JSZip** | Pages Function: `node-list-xlsx.ts` (hand-rolled `.xlsx` zip) imported from `/api/walkthroughs/{id}/node-list` | isolate |
| **fflate** | `visio/safe-unzip.ts` → `visio-import-CJTpkKeH.js` | **19,929** (whole chunk) |
| **exceljs** | Function/server: `node-sheet-workbook.ts` via `node-sheet-actions.ts` | isolate (already #820) |

`apps/web/package.json` lists all three: `jszip`, `fflate`, `exceljs`. No existing GitHub issue.

## Home fonts (#775)

Puppeteer, `Accept-Language: en-US`, live `/`:

| GET | Bytes |
| --- | ---: |
| fonts.googleapis.com CSS | **11,572** |
| Geist `…MEwcGFU.woff2` | **29,400** |
| **Total** | **40,972 / 2 GETs** |

Still render-blocking Google CSS in Home HTML. Previous English Home was **64,100 / 3 GETs**. Do not close #775.

Raw: `watch-43.json`, `watch-43-fonts.json`.
