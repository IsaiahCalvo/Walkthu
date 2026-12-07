# Watch window 3, cycle 7 — storage-sign Function proxy (#762)

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.

Probe: live `walkthru-ey6.pages.dev` TTFB of the signed-storage proxy vs static HTML. No real token. No sign-in.

Every signed media URL is rewritten to same-origin `/storage/v1/object/sign/walkthrough-assets/…` (`toSameOriginStorageSignedUrl` in `storage-urls.ts`). `_routes.json` sends that prefix to the Pages Function. `proxySignedStorageRequest` **streams the object through the isolate** (`fetch` Supabase, return the body). It is not a 302 to R2.

## Live TTFB (IAD, 4 hits)

| Path | HTTP | Body | First | Warm median | Warm min–max | Cache |
| --- | ---: | --- | ---: | ---: | --- | --- |
| `/` static | 200 | HTML 2,650 B | 284 ms | **51 ms** | 43–68 | `max-age=0` |
| Sign path, **no token** | 404 JSON | 22 B (`Not found.`) | 277 ms | **277 ms** | 72–474 | (none) |
| Sign path, **fake token** | 400 from Supabase | 93 B `InvalidJWT` | 72 ms | **343 ms** | 314–583 | `private, no-cache` |

A 22 B Function 404 is already ~**5×** static HTML. A proxy hop to Supabase (even for a 93 B JWT error) sits at **~340 ms** warm. Real PDF range requests and original photos (see #813) pay that isolate plus the bytes through Workers.

Do not close #762. Pair with #813 (thumbs) and #820 (smaller isolate). Cheapest: 302 to the Supabase/R2 URL, or only proxy private objects.

Raw: `watch-27-proxy.json`.
