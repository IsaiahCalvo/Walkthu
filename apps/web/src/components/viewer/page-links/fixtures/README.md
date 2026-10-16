These tiny fixtures are derived solely from the synthetic authored Walkthu public
fixture `apps/web/public/dev-page-link-fixtures/image-page.png` (first added in
19cae6b25ccff06b86efa95c9cddbf55b59f97bd). No customer or third-party photo is used.
The derived fixtures and generator are covered by the existing parent MIT license
(`../LICENSE`, copyright 2026 Walkthu contributors).

`authored-page.heic` is a 32×24 one-frame HEIC, SHA256
`e09d12b946c2692042b6efe8011ff198624addb70f860948705c2e4b613dd6d8`.
`authored-page.rgb` is its uncompressed 32×24 RGB reference before lossy encoding,
SHA256 `aa137bbad55d55066b4848cc0ef6feb621555d5063c02c960422272ed7e95805`.

Exact cached FFmpeg/libx265 argv, source/tool hashes, bounded execution receipts,
stdlib HEIC item wrapping source, and actual installed decoder tests are in
`docs/research/page-link-mvp-audit/heic-preview/`. The test compares actual decoded
RGBA with this RGB reference (mean absolute channel difference <30); canvas
serialization is an authored jsdom boundary, not a browser raster claim.
