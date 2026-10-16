# Page-link owner UI source audit

Reviewed root commit `4e7651a010f4ec612f8479d68b7dc8c054934e84` on 2026-10-16.
Review workspace: `/workspace/scratch/indoor-native-viewer`, HEAD `0684f1c`
before this documentation commit. All 15 page-link/viewer/level-control inputs
listed below have identical Git blobs in the reviewed root and this workspace.
Only this document is changed by this audit.

One concrete user-facing issue remains: the independent Sheet level widget can
cover the anchored top picker. The requested core interactions are implemented
in the actual viewer, as mapped below. This is a source review, not a rendered
screenshot or browser acceptance result.

## Finding P2: Sheet level covers the top-edge picker

`viewer-page-link-overlay.tsx:43` always places the physical-level widget at
`left-3 top-12 z-[11] w-64`, with pointer events enabled. It is a sibling of the
focus content and takes no part in its layout reservation. `LevelSelect`
(`physical-levels/level-select.tsx:9`, `:14`) normally displays a select and a
New level control, each with a 32px minimum height, plus spacing and panel padding.
No close/collapse control removes this widget while selecting a link.

For a **600×900 CSS-pixel focus content area**, selecting the top edge takes the
anchored branch in `focus-layout.ts:47`: picker x=90, y=16, width=420, height=297.
At the normal 16px root font size, the level widget occupies x=12…268 starting
at y=48 and extends below y=112 even before all spacing/padding. These rectangles
intersect the picker's header and search area. The picker's stack level is 4
(`page-link-focus.css:15`), below the widget's 11. Its search/header are rendered
in that overlapping region (`page-link-picker.tsx:59`, `:71`). Thus clicks on the
covered left portion reach level controls instead of the search/picker; text and
thumbnail content can be obscured. This does not depend on an error, stale
storage, a custom plan or opening the New level form.

Reproduce when a rendering slot is available: open a normal editable walkthrough
with current PDF metadata, size the **focus area** to 600×900, enter Link, then
open its top-edge plus. Check pointer hit-testing on the left half of Find a page.
The proposed correction is to make level controls and picker share reserved
layout or put the optional level control in non-overlapping chrome. Keep page
linking usable with unassigned levels; do not require classification first.
No app fix or browser reproduction was performed in this read-only lane.

## Owner requests mapped to actual source

| Request | Source-backed implementation |
| --- | --- |
| Link immediately right of Pin | `walkthrough-viewer.tsx:323` supplies `afterPin`; `viewer-toolbar.tsx:588` renders it immediately after the Pin favorite button and before the pinned-tools visibility control. It is in the editable toolbar. |
| Temporary Survey-style scrollbar | `page-link-picker.tsx:73` uses `TemporaryScrollList`. Its source shows a noninteractive 5px overlay thumb only on actual overflow scroll, holds 600ms then fades 200ms; mount/hover/focus do not wake it. Native tracks are hidden, with no reserved scrollbar width. This finding concerns the Link picker, not a global scrollbar redesign. |
| Compact plus | `focus-layout.ts` gives the visible disc at most 28px with a normal 44px hit region; `page-link-focus-view.tsx:80` uses a 14px plus for an unconnected edge. Connected edges show their page number. |
| Focus the current page; other pages vanish | `use-viewer-page-links.ts` captures the current page bounds and view/scroll restoration. The focus leaf renders only `current`, changes its entry rectangle to fitted layout after two animation frames, and CSS transitions the geometry over 240ms. The real mounted document is made inert/aria-hidden and fades to opacity zero via `walkthrough-viewer.tsx` and `viewer-page-links.css`. Reduced motion disables transitions. |
| Anchored scrollable thumbnails with existing neighbors | `focus-layout.ts` anchors to the chosen edge when space permits and uses a bottom sheet on small content areas. `PageLinkPicker` renders actual sheet previews in a scrollable list and `connectionCaption()` includes top/right/bottom/left existing neighbors per candidate. Occupied edges have separate open/replace/unlink actions. The overlap finding above obstructs this otherwise wired flow at some sizes. |

`SheetPreview`/`page-preview-session` load actual PDF/image previews, not synthetic
page illustrations in the production call path. Those asynchronous previews can
show a loading state; this review does not establish paint timing or visual
animation smoothness. The original owner images were not present in this lane;
comparison uses the five explicit owner demands supplied by the parent.

## Exact input Git blobs

Paths below are relative to `apps/web/src/components/viewer/`.

| Input | Git blob |
| --- | --- |
| `walkthrough-viewer.tsx` | `827b57860e2dd8d0b22590069d91b6b6d15d046e` |
| `viewer-toolbar.tsx` | `7bea4e2708acf4e499d724a93e1373a8d6584d40` |
| `page-links/link-icon.tsx` | `848d6f6297d3df630a40693ae7de2d774313a9c1` |
| `page-links/use-viewer-page-links.ts` | `fa0c61f44fbf10e67a1781013dbbc73dc835e1cd` |
| `page-links/page-link-focus-view.tsx` | `4975badf6f9eb32d161bf5c2705d78ca7286ac23` |
| `page-links/focus-layout.ts` | `72cd45f1861cb8123199248aabf379a9c9129f25` |
| `page-links/page-link-focus.css` | `2bae6f6650a033b83185071a2e0ac7c5000ae934` |
| `page-links/page-link-picker.tsx` | `e64c4e35c20dca643421b1a15d2756ca885afb91` |
| `page-links/temporary-scroll-list.tsx` | `faae1199ce1d91e364eb196e6bd2e8dae2d993a7` |
| `page-links/temporary-scroll-list.css` | `8b6f86617dad4ed6396f1f62fd6acfa123dd2700` |
| `page-links/viewer-page-link-overlay.tsx` | `d2ae51cc3090a023767e8c4e5217e5c3127b1c16` |
| `page-links/viewer-page-links.css` | `56c2a7afe4769c536418cb60a0e4cd87d5bd82b0` |
| `page-links/sheet-preview.tsx` | `58e743b6f270a30e3b799e4d19d5d94b716c62f9` |
| `page-links/page-preview-session.ts` | `2c9ab767baa7e250150e1493c0b82cfa5905b802` |
| `physical-levels/level-select.tsx` | `b4320719d1d8c5832a49acef7d34e464e844d273` |

## Limits

Only source reads, small Git metadata comparisons and this documentation write
were performed. No application edits, imports, test runners, browser, compiler,
archive/data reads or heavy hashing were run. Existing historical demo/browser
reports were read as implementation context, not reused as acceptance evidence
for current root or physical devices. The source-derived overlap finding needs a
focused rendered regression after correction; no general styling churn is proposed.
