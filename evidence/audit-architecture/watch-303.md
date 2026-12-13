# Watch window 31 cycle 5 — Hosting cost per active user

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No dashboards. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **252 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,161 ms** (watch-302)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Public STT price is unchanged vs watch-83/…/293 (`gpt-transcribe` **$0.0045/min**); no new Whisper data, so no comment. Notes public list **did** change (below); that is not STT.

Leftover `walkthrough` latest listed watch-301 `55e1f4ab` **CANCELED** (`dpl_35WoLyPbs7MPcZmtLiN9YthufqGT`). Watch-302 `fa1d27e3` not listed. Last READY `956bcf95`. #763 stays open.

## Prices this tick (2026-12-13 ~07:20 UTC)

| Source | Still |
| --- | --- |
| Code `PRICE_PER_MINUTE` | `gpt-transcribe` **$0.0045/min**, `gpt-4o-mini-transcribe` **$0.003** |
| [developers.openai.com/api/docs/pricing.md](https://developers.openai.com/api/docs/pricing.md) | **gpt-transcribe $0.0045/min**; mini **$0.003/min**; gpt-6-luna Standard now **$0.05 / $0.25** (watch-293 was **$0.10 / $0.50**) |
| Code `OPENAI_TEXT_PRICES["gpt-6-luna"]` | still **[0.1, 0.5]** (checked 2026-12-01) |
| CF Workers | Free **100,000/day**; Paid **$5 + 10 M + $0.30/M**; static unlimited **$0** |
| Supabase Pro | **$25**, **250 GB** egress then **$0.09/GB**, **100 GB** file storage |

Poll still **4 s** (`AI_JOB_POLL_INTERVAL_MS = 4_000`). Dual-pass still off unless `WALKTHROUGH_OPENAI_TIMING_MODEL` is `on`. Default notes still `gpt-6-luna`. OpenAI pricing.md **26,951 B** (same as watch-293; luna Standard cells halved in place). Supabase HTML **411,126 B** (same as watch-293; flags `$25` / `250 GB` / `$0.09` still present). CF HTML **282,187 B** (watch-293 281,826, **+361 B**, back to watch-283; flags still present).

## Per active user / month (same model as watch-49/…/293)

| Line | Count | $ at 1 user | 10 DAU | 100 DAU | Already filed |
| --- | ---: | ---: | ---: | ---: | --- |
| OpenAI `gpt-transcribe` | 600 min | **$2.70** | $27 | $270 | default path; on-device is #1011 |
| Notes `gpt-6-luna` (code hold) | 30 jobs | **~$0.11** | $1.10 | $11 | bench 0.06¢ / 3.4 min at $0.10/$0.50 |
| Notes `gpt-6-luna` (public list) | 30 jobs | **~$0.055** | $0.55 | $5.50 | list now $0.05/$0.25 |
| Dual-pass diarize (off) | 0 | **$0** | $0 | $0 | **+$12** if turned on (#766) |
| CF Pages static | hashed 1y | **$0** | $0 | $0 | unlimited static |
| CF Functions | ~11,580 | **$0** | 3.9k/day | 39k/day | Free to **~259 DAU** |
| Supabase Pro egress (1.5 MiB) | ~2.5 GB | **$0** | 25 GB | 246 GB | 250 GB include |
| **Variable total (code path)** | | **~$2.81** | **~$28** | **~$281** | almost all STT |
| **Variable total (public notes)** | | **~$2.76** | **~$28** | **~$276** | still almost all STT |

Sold Walkthru Pro 50 is **$12/user** with **2 h** cloud STT → **$0.54** API. The 20 min/day model is **10 h/month**, above that cap.

Function split unchanged: poll **9,000 (78%)**, photo proxy **1,680**, Home previews **600**, `asset-urls` **150**, manifest+bootstrap **150**.

## Cheapest changes

1. Do **not** turn on `WALKTHROUGH_OPENAI_TIMING_MODEL` or `WALKTHROUGH_ASSEMBLYAI_COMPARE` (#766). Dual-pass **~$12/user/mo**.
2. [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) on-device Whisper base.en default → **$0** STT (**$2.70** saved).
3. Else `gpt-4o-mini-transcribe` at **$0.003/min** saves **~$0.90/user/mo**.
4. Stop the 4 s poll (#769) before CF $; it is **78%** of Function count.
5. Thumbs (#813) still $0 until egress passes 250 GB.

Do not chase: Postgres, empty `pdf-lib`, CF Functions $ at 10/100 DAU. Do not file a new issue for the notes list cut: STT still dominates, and the product hold still uses the Dec 1 **$0.10 / $0.50** constants.

Raw: `watch-303-cost.json`, `watch-303-prices.json`
