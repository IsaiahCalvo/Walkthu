# Watch window 3, cycle 10 — remaining Pages Function routes

`origin/master` still `e2712a0f`. Nightly **0** of that SHA. Latest READY still `qa-evidence` `75961e30`. #811 still draft 04:41. Nothing in #759–#839 to close.

`_routes.json` sends `/api/*`, two MCP well-known paths, `/auth/callback`, `/manifest.webmanifest`, and the storage-sign prefix to one Pages Function (#820).

Live `walkthru-ey6.pages.dev`, 4 curls each (IAD). Isolate is shared, so later paths are not true cold starts.

| Path | HTTP | Body | First TTFB | Warm median | Warm min–max |
| --- | ---: | ---: | ---: | ---: | --- |
| `/` static HTML | 200 | 2,650 B | 50 ms | **49 ms** | 46–69 |
| `/favicon.ico` static | 200 | 750 B | 99 ms | **52 ms** | 52–62 |
| `/manifest.webmanifest` | 200 | 382 B JSON | 456 ms | **303 ms** | 42–306 |
| `/api/_page-data/bootstrap` | 200 | 201 B `user:null` | 63 ms | **408 ms** | 317–558 |
| `/api/_page-data/auth-state` | 200 | 53 B | 458 ms | **60 ms** | 55–316 |
| `/api/_page-data/home` | 200 | 21 B `signed-out` | 462 ms | **279 ms** | 56–290 |
| `/auth/callback` | 307 | 0 | 268 ms | **76 ms** | 61–511 |
| `/api/walkthroughs/home` | 307 | 0 | 75 ms | **65 ms** | 49–318 |
| `/.well-known/.../mcp` | 200 | 204 B | 51 ms | **63 ms** | 56–435 |
| `/api/nope-audit-watch-30` | 404 | 22 B JSON | 55 ms | **56 ms** | 48–56 |

`SpaApp` always `fetch("/api/_page-data/bootstrap")`. `/auth` also fetches `auth-state`. Watch-29 network already showed those hits on live `/` and `/auth`.

A bounce therefore runs **2 Functions** (manifest + bootstrap) before any walk. `/auth` runs **3**. Bodies are 53–382 B. Static HTML is already **49 ms**; the extra Functions sit in the **60–560 ms** band through the 5.9 MiB isolate.

`pdf-export.worker` (**557 KiB**) is only constructed from `bake-in-worker.ts` on export. WebMCP mounts only when `user.isGuest` is false. Neither is a signed-out cost.

Do not close #759 / #820. New finding: signed-out bootstrap should be static JSON (or inlined) so #759 alone does not drop Home to one Function.

Raw: `watch-30-functions.json`.
