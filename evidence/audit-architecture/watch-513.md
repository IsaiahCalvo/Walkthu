# Watch window 52 cycle 5 — Hosting cost per active user

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY still `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still **`app-CWmCmblv.js`** (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,698 ms** (watch-512). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No dashboards. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium still in the deploy
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **244 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,698 ms** on `app-CWmCmblv.js` (watch-512)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Public STT price is unchanged vs watch-83/…/503 (`gpt-transcribe` **$0.0045/min**); no new Whisper data, so no comment.

Leftover `walkthrough` latest listed `qa-evidence` `a83f8182` **CANCELED** (`dpl_8vow3i3Ss3jvzNERWXHxYEE3F7Zv`). Watch-509 `888bbe72` / watch-510 `b919c094` leftover never listed. Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

## Prices this tick (2026-12-19 ~22:00 UTC)

| Source | Still |
| --- | --- |
| Code `PRICE_PER_MINUTE` | `gpt-transcribe` **$0.0045/min**, `gpt-4o-mini-transcribe` **$0.003** |
| [developers.openai.com/api/docs/pricing.md](https://developers.openai.com/api/docs/pricing.md) | **gpt-transcribe $0.0045/min**; mini **$0.003/min**; gpt-6-luna Standard **$0.05 / $0.25** |
| Code `OPENAI_TEXT_PRICES["gpt-6-luna"]` | still **[0.1, 0.5]** (checked 2026-12-01) |
| CF Workers | Free **100,000/day**; Paid **$5 + 10 M + $0.30/M**; static unlimited **$0** |
| Supabase Pro | **$25**, **250 GB** egress then **$0.09/GB**, **100 GB** file storage |

Poll still **4 s** (`AI_JOB_POLL_INTERVAL_MS = 4_000`). Dual-pass still off unless `WALKTHROUGH_OPENAI_TIMING_MODEL` is `on`. Default notes still `gpt-6-luna`. OpenAI pricing.md **28,205 B** (**0** vs watch-433/503; STT rows unchanged). Supabase HTML **411,117 B** (0 vs watch-433). CF HTML **285,464 B** (0 vs watch-433; still 100,000/day and +$0.30).

## Per active user / month (same model as watch-49/…/503)

| Line | Count | $ at 1 user | 10 DAU | 100 DAU | Already filed |
| --- | ---: | ---: | ---: | ---: | --- |
| OpenAI `gpt-transcribe` | 600 min | **$2.70** | $27 | $270 | default path; on-device is #1011 |
| Notes `gpt-6-luna` (code hold) | 30 jobs | **~$0.11** | $1.10 | $11 | bench 0.06¢ / 3.4 min at $0.10/$0.50 |
| Notes `gpt-6-luna` (public list) | 30 jobs | **~$0.055** | $0.55 | $5.50 | list still $0.05/$0.25 |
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

Do not chase: Postgres, empty `pdf-lib`, CF Functions $ at 10/100 DAU. Do not file a new issue for the notes list cut: STT still dominates, and the product hold still uses the Dec 1 **$0.10 / $0.50** constants. Do not close #766 / #769. Do not re-hand #1011.

Raw: `watch-513-cost.json`, `watch-513-prices.json`
