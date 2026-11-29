# Walkthu #432: [Tester] Walkthru: idle walk tab memory grows until Chrome Aw, Snap error 9

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/432
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk that has a large plan PDF (here: Pass149 South Amboy QA, a 36″×24″ first-floor sheet).
2. Stay at 1280×800, leave the walk tab in the foreground, and do not draw, search, or pan.
3. Open Chrome Task Manager (Shift+Esc), filter to Walkthru, and note that tab's Memory footprint and CPU right after the walk has painted.
4. Leave the tab idle for about 60 seconds and read the same row again.
5. Wait about another minute, or click a node pin if the tab is still up.

## What went wrong

On Walkthru Nightly `e57044c` (PR #367), after one Reload of Pass149 at 5:02:35 PM ET Nov 26, Chrome Task Manager (filtered “Walkthru”) showed:

- Pass149 tab (PID 2382656): 295,836K (~296 MB) right after load (~5:02:55 PM ET), CPU 7.0, Network 0.
- Same tab about 60 seconds later (~5:03:55 PM ET): 817,872K (~818 MB), CPU still 7.0, Network still 0. About +522 MB in one idle minute.
- Another Walkthru tab not on this walk (PID 1840188) stayed at 49,408K then 49,820K, CPU 0.0, Network 0.

About two minutes after load, the Pass149 tab crashed with Chrome’s “Aw, Snap!” / “Error code: 9” (seen after a single click on the Node 1 pin; the click was not required to start the growth). Screenshots from Pass 185 (described, not uploaded): taskmgr-after-load.webp, taskmgr-60s.webp, crash-on-node1.webp.

This is the same Chrome error 9 seen on this walk in Pass 154 (the Pass151 tab), Pass 179 (during a CLOSET search; logged as non-repro after Pass 180 because a reload and the same search survived), and this Pass 185 reload. Pass 185 shows the crash can happen while the tab is only sitting idle, so Pass 179 was likely the same leak, with search maybe only finishing the tab sooner. This is not a search-only crash, and it is not #428 (PDF search joins neighbouring labels).

Code notes on live `e57044c` (not a single proven line, but the idle allocator is local, not a failed-save retry):

- This is not a `mutate_saved_annotations` retry loop after the afternoon 500/504 (#423, #424, #425). In the 5:02–5:04 PM ET reload window there were no `mutate_saved_annotations` RPCs. Chrome’s Network column was 0 in both Task Manager snapshots.
- `PdfRenderer` remounts the entire PDF session whenever `signedUrl` changes (`key={\`${signedUrl}…\`}` in `apps/web/src/components/viewer/pdf-renderer.tsx`). Signed PDF URLs are refreshed on a 60 s skew / 30–60 s timer (`SIGNED_PDF_URL_REFRESH_SKEW_MS` in `walkthrough-viewer-registry-asset-urls.ts`). A remount tears down and rebuilds pdf.js plus canvases.
- `usePdfSharpPageBitmap` can allocate a full-page sharp canvas up to 16 MP (~64 MB) plus the retained base canvas (8 MP budget). `usePdfHighFidelityTiles` resets its `lastTileKey` whenever its effect re-runs, so an unstable dependency would keep painting new tile canvases. For this 36″×24″ sheet (2592×1728 pt), repeated full-page rasters at that budget match the observed ~+520 MB/min if old bitmaps are not released.
- `buildPageTextData` is the #428 search haystack; this crash happened with Search closed, so it is not required for the leak. No evidence that realtime re-subscribe was the allocator. `useSyncStatus` only polls local outbox counts every 2 s.

Backend (shared Survey Supabase, no secrets): the minute-by-minute PostgREST “Thread killed by timeout manager” lines since 3:55 PM ET do **not** line up with this walk tab as the thing keeping the backend unhealthy. While the Pass149 tab was crashed (about 4:28–5:01 PM ET), walkthroughs/nodes/annotations Data GETs were zero most minutes, but timeout kills continued almost every minute. The 5:02–5:04 PM ET reload produced a burst of successful walk-model GETs (15–23 `walkthroughs` reads per minute, plus matching nodes/floors/annotations reads, all 200; no mutate RPCs) and did not uniquely spike the kills. The 7% CPU and 520 MB/min growth with Network 0 point to a local render/allocation loop. Opening this walk does generate a read burst, but the timeout kills also run when this client is not requesting the walk.

Walkthru Nightly `e57044c` (PR #367). The app shows no build number.

Evidence (Pass 185, no secrets; screenshots described, not uploaded): taskmgr-after-load.webp, taskmgr-60s.webp, crash-on-node1.webp. The crashed tab was left as-is (no second Reload).

## What it should do

After the plan has loaded, an idle walk tab should keep a stable memory footprint. A second Walkthru tab that is not on this walk should be a fair comparison. The tab should stay usable.

## Files

- `taskmgr-after-load.webp`
- `taskmgr-after-load-2.webp`
- `taskmgr-after-load-3.webp`
- `taskmgr-after-load-4.webp`
- `taskmgr-after-load-5.webp`
- `taskmgr-60s.webp`
- `taskmgr-60s-2.webp`
- `taskmgr-60s-3.webp`
- `taskmgr-60s-4.webp`
- `taskmgr-60s-5.webp`
- `crash-on-node1.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
