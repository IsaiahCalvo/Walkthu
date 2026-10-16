The Link focus session now previews HEIC pages with the already-installed lazy
local `heic-decode` package. It retains the existing two-job session queue, exact
page-zero image semantics, natural geometry, and PDF/PNG/JPEG/WebP branches.

Downloads are streamed and capped at32MiB even without Content-Length. The helper
checks the actual file brand, permits only page0, and reads lazy dimensions before
RGBA decode (8192px per dimension,16Mi pixels, at most32 image handles). Output is
at most1600px for focus or180px for thumbnails. The codec is noncancelable: teardown
retains its job and handles until settlement, then disposes; no late raster is
published. Canvas storage is cleared in finally. JPEG data URLs create no object
URL lease. No source fixes, page links, classifications, or tracking state change.

Actual final21/21 controls, four-file ESLint, and scoped TypeScript check passed.
The real installed decoder read the actual2761B derived HEIC and produced32×24
nonuniform RGBA, within the predeclared lossy RGB tolerance. Other controls cover
metadata/stream bounds, rejected formats/pages, export failure, cap geometry,
late cancellation, two retained codec jobs, exact PDF page and raster compatibility.
Canvas is authored in jsdom; no new browser/server check or full app gate is claimed.

Final interval46.446019s; five separate measured intervals total89.768860s under
the original120s cumulative execution bound. This is not a continuous task-wall
measurement. Final tests10.590531s, lint11.892013s, scoped types22.755071s. CPU0,
pinned Node22.23.3, heap256MiB, one worker, original5s/10s case/hook limits,
.5s resource checks, no OOM change, all declared process groups absent and all
pinned inputs unchanged. Full verification is coordinated by the root agent.

Failed preflight (wrong Python path), failed external setup resolution, and failed
fixture URL resolution remain failed. Earlier seven raster/PDF cases passed in
the fixture-URL attempt, but that attempt collected no HEIC controls. Final logs
and source/config guards are under passed/; prior receipts are separate.

Fixture source is the existing synthetic public PNG, not downloaded imagery.
ImageMagick HEIC was read-only, so encoding was not attempted with it. Cached
FFmpeg/libx265 generated one image with pools disabled and one codec thread. A
small stdlib ISO-BMFF wrapper preserved its exact hvcC and coded sample. Actual
installed heic-decode accepted and decoded it. The encoder's50ms sampled group RSS
is not an exact memory/thread peak certificate. MIT notice is retained in the
page-links license; no third-party photo license is asserted.

See results.json for exact source/tool/fixture hashes and commands. No physical
accuracy, device, delivery, full typecheck/build, or customer-file claim follows.
