# Watch cycle 1 — Lighthouse on local production Home

Measured product commit: `40c870b8`. `origin/master` HEAD: `ea1562ff` (favicon #731 only). No audit-arch fix PRs after `bf66a7a`.

Local `vite preview` of `apps/web/dist` on `http://127.0.0.1:4173/`. Lighthouse 13.7.0, HeadlessChrome 157. No sign-in.

Throttling:

- Desktop preset (simulate)
- Mobile: Slow 4G (150 ms RTT, 1.6 Mbps down, 4× CPU)

## Scores

| | Desktop | Mobile 4G |
| --- | ---: | ---: |
| Performance | 99 | 86 |
| FCP | 0.4 s | 1.4 s |
| LCP | 0.9 s | **4.2 s** |
| Speed Index | 0.4 s | 1.9 s |
| TBT | 0 ms | 0 ms |
| TTI | 0.9 s | 4.2 s |
| CLS | 0 | 0 |
| Total transfer | 547 KiB | 547 KiB |
| Unused JavaScript | 416 KiB | 416 KiB |

## Unused JS on Home (same on both form factors)

| Chunk | Transfer | Unused |
| --- | ---: | ---: |
| `vendor-editor-BYEsJdUD.js` | 150 KiB | 139 KiB |
| `vendor-pdfjs-Be45Eedx.js` | 120 KiB | 116 KiB |
| `app-BkKO91N0.js` | 149 KiB | 110 KiB |
| `vendor-supabase-CNgwye8v.js` | 54 KiB | 52 KiB |

This is issue #761. Comments posted with the before table. Do not close until a later Lighthouse run shows unused editor/PDF chunks near 0 and mobile LCP well under 4 s.

## Google Fonts (#775)

Loaded on the critical chain:

- `fonts.googleapis.com` CSS: 1,300 B
- `fonts.gstatic.com` Geist woff2: 29,830 B
- Longest unthrottled chain: HTML → CSS → woff2 = 179 ms local

`preconnect` is present. The stylesheet is still third-party and render-blocking.

## Not filed

- `/favicon.ico` 404 on this `dist`: the preview was built from `40c870b8`. `origin/master` `ea1562ff` (#731) already adds `/favicon.ico`, `/favicon.svg`, and the Apple touch icon. Stale dist, not a regression.
- `/api/_page-data/bootstrap` returned the SPA HTML (1,226 B) because this probe used `vite preview`, not `wrangler pages dev`.

## Master / Nightly this cycle

- `origin/master`: `ea1562ff` (unchanged).
- Nightly READY: `qa-evidence` `6f4b8bae` (this audit's pass-7 evidence). Product SHA unchanged. #817 still open.
- Open PRs against master: none for #759–#821. Watch [#811](https://github.com/IsaiahCalvo/Walkthu/pull/811) (Home like Survey) if it merges.

Raw numbers: `lighthouse-home.json`.
