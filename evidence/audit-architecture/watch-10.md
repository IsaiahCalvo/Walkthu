# Watch cycle 10 — SPA index.html preloads on every URL

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA (~2.5 h). Latest READY still `qa-evidence`. #811 unchanged (04:41).

## Probe: same HTML on `/`, `/try`, `/auth`, `/login`

Local `vite preview` (dist `40c870b8`) and live `https://walkthru-ey6.pages.dev`:

| Host | Paths | Bytes | md5 | `vendor-editor` + `vendor-pdfjs` |
| --- | --- | ---: | --- | --- |
| 127.0.0.1:4173 | `/` `/try` `/auth` `/login` `/share/x` | 2,422 | `dfceaa18` | yes |
| walkthru-ey6.pages.dev | `/` `/try` `/auth` `/login` | 2,648 | `cadfc613` | yes |

One SPA `index.html` for every route. Unused JS **416 KiB** is a first-visit cost, not Home-only.

Lighthouse unused CSS on Home: **0** (not filed).

Comment: https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7475272195

No new issue. Top-15 unchanged.
