# Watch window 4, cycle 4 — walk-open details Function fanout (#769)

`origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on watch-33 `ab60af70` (`dpl_5P2Z9Mb5jTEbezYZ5iHRm3vDtNHW`). Nothing in #759–#868 to close.

## Hits on open

Home `onOpenIntent` (hover / press) calls `warmWalkthroughOpen`: preload viewer + `GET details?level=initial` (10 s TTL). Mount `takePrefetch`s that or fetches again. `first-page-preview` runs in parallel (no `requireUser`; two table reads then R2, cap **300 KiB**). Registry waits **4 s** then `GET details?level=full`. Other stored tabs warm at **5 s**.

A pointer-then-click open is **3 Pages Functions** before the walk is idle: initial details + preview + full details. A tap with no hover is the same three (mount fetch instead of prefetch). Transcription poll (#769 / watch-31) is extra once Audio is open.

Live unsigned dummy UUID, `walkthru-ey6.pages.dev`, 4 hits each:

| Path | HTTP | First | Warm median | Warm min–max |
| --- | ---: | ---: | ---: | --- |
| `/` static | 200 | 88 ms | **55 ms** | 46–64 |
| `GET …/details?level=initial` | **307** `/auth` | 346 ms | **414 ms** | 35–513 |
| `GET …/details?level=full` | **307** `/auth` | 173 ms | **568 ms** | 341–673 |
| `GET …/first-page-preview` | **404** 17 B | 633 ms | **312 ms** | 307–520 |

Details is `requireUser` + unbounded `getWalkthroughDetails` (#803). Preview 404 still pays isolate TTFB; a signed-in hit streams up to 300 KiB through the same 5.9 MiB isolate (#820 / #762).

Do not close #769. Cheapest: skip `level=full` until Nodes/photos are needed; serve first-page.jpg from R2/static, not the isolate.

Raw: `watch-34-details.json`.
