# Watch window 6 cycle 15 — Hosting cost per active user

`origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**. Live Pages `app-B0Zvs1pa.js` **590,909 B**. No live sign-in. No dashboards. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium still **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function (this tick TTFB **49 ms** warm)
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` still **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains

## Prices this tick (2026-12-10 ~05:40 UTC)

| Source | Still |
| --- | --- |
| Code `PRICE_PER_MINUTE` | `gpt-transcribe` **$0.0045/min**, `gpt-4o-mini-transcribe` **$0.003** |
| [openai.com/api/pricing](https://openai.com/api/pricing/) | **GPT-Transcribe $0.0045/min** (watch-49 this page listed live transcribe $0.017 and hid the file model) |
| CF Workers | Free **100,000/day**; Paid **$5 + 10 M + $0.30/M** |
| Supabase Pro | **$25**, **250 GB** egress then **$0.09/GB**, **100 GB** file storage |

Poll still **4 s** (`AI_JOB_POLL_INTERVAL_MS`). Dual-pass still off. Default notes still `gpt-6-luna`.

## Per active user / month (same model as watch-49)

| Line | Count | $ at 1 user | 10 DAU | 100 DAU | Already filed |
| --- | ---: | ---: | ---: | ---: | --- |
| OpenAI `gpt-transcribe` | 600 min | **$2.70** | $27 | $270 | default path; on-device is #1011 |
| Notes `gpt-6-luna` | 30 jobs | **~$0.11** | $1.10 | $11 | bench 0.06¢ / 3.4 min |
| Dual-pass diarize (off) | 0 | **$0** | $0 | $0 | **+$12** if turned on (#766) |
| CF Pages static | hashed 1y | **$0** | $0 | $0 | unlimited static |
| CF Functions | ~11,580 | **$0** | 3.9k/day | 39k/day | Free to **~259 DAU** |
| Supabase Pro egress (1.5 MiB) | ~2.5 GB | **$0** | 25 GB | 246 GB | 250 GB include |
| **Variable total (typical)** | | **~$2.81** | **~$28** | **~$281** | almost all STT |

Sold Walkthru Pro 50 is **$12/user** with **2 h** cloud STT → **$0.54** API. The 20 min/day model is **10 h/month**, above that cap.

Function split unchanged: poll **9,000 (78%)**, photo proxy **1,680**, Home previews **600**, `asset-urls` **150**, manifest+bootstrap **150**.

## Cheapest changes

1. Do **not** turn on `WALKTHROUGH_OPENAI_TIMING_MODEL` or `WALKTHROUGH_ASSEMBLYAI_COMPARE` (#766). Dual-pass **~$12/user/mo**.
2. [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) on-device Whisper base.en default → **$0** STT (**$2.70** saved). Public list now matches code at **$0.0045/min**.
3. Else `gpt-4o-mini-transcribe` at **$0.003/min** saves **~$0.90/user/mo**.
4. Stop the 4 s poll (#769) before CF $; it is **78%** of Function count.
5. Thumbs (#813) still $0 until egress passes 250 GB.

Do not chase: Postgres, empty `pdf-lib`, CF Functions $ at 10/100 DAU.

Leftover Vercel `walkthrough` CANCELED on watch-58 `ce579b60` (`dpl_Actrcv8he8WgiNG39BqG7AbPPEa2`).

Raw: `watch-59-cost.json`
