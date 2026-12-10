# Watch window 6 cycle 7 — leftover follow-ons #763 / #840 / #769, plus Whisper size vs field words

`origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

60-min heap sampler still running (`walkthu-heap-60`, started 03:28:08 UTC). At **751 s** (~12.5 min idle after t8): heap **9.41 MB**, DOM **958**, listeners **811**, documents **12**, network frozen at **51**. Same plateau as t8. Harvest when the 60-min timer lands (~04:28 UTC).

## #763 leftover Vercel `walkthrough`

`vercel.json` on `master` is still `"**": false, "master": true`. GitHub still opens a deploy on every push. Ignore Build is still **CANCELED** (exit 0), not disconnected.

| Push | SHA | State | Deployment |
| --- | --- | --- | --- |
| `qa-evidence` watch-50 | `f7dd4c24` | **CANCELED** | `dpl_FwvHrhD3PWzZXLgQBAPpawF33ybi` |
| `master` | `29e3048e` | **CANCELED** production | `dpl_JLambCy6MVKPEX2uEjSJBTMKU1sz` |
| last leftover **READY** | `956bcf95` | READY | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Nightly is the one that **READY**s `master`. Leftover `walkthrough` still meters a Git event per evidence push. Do **not** close.

## #840 Home search 100-RPC loop

`list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. Search still pages `get_walkthrough_home_summary` (no name/address argument) and filters in JS. PGlite 200-walk miss from watch-45: **2** calls / **201** rows / **5 ms**. The cap is still **100 HTTP RPCs** on a real library.

Live unsigned `GET /api/walkthroughs/home?q=test` is **307** `/auth` (`requireUser`) before that loop:

| | HTTP | TTFB |
| --- | ---: | ---: |
| first | 307 | **325 ms** |
| warm median (n=6) | 307 | **56 ms** |
| static `/` | 200 | **44 ms** |

Do **not** close.

## #769 4 s transcription poll

`AI_JOB_POLL_INTERVAL_MS` is still **4_000** → **15** Function hits / min while a job is active. Watch-49: **9,000** / user / month, **78%** of Functions.

Live unsigned `GET /api/walkthroughs/{uuid}/ai-jobs?surface=transcription…`:

| | HTTP | TTFB |
| --- | ---: | ---: |
| first | 307 `/auth` | **416 ms** |
| warm median (n=6) | 307 | **302 ms** |

SPA `/ai-jobs` (no `/api`) is HTML 200 and is **not** the poll. Do **not** close.

## Whisper tiny vs base vs small (same clips)

Headless Chrome, transformers.js 2.17.2, quantized WASM, WebGPU adapter still null. Same JFK **11 s** wav as watch-50, plus a **21.82 s** field-words clip (`edge-tts` GuyNeural) using the bench walk hints: PTZ, IDF-3, Cat6A, Verkada, Conference Room 304, Wireless Access Point, Card Reader, Stair B, Fixed Dome, Lobby.

JFK WER is **0%** on all three (demo sentence, not field language).

| Model | JFK load / transcribe | Field load / transcribe | vs realtime (field) | 20 min walk | Field WER | Distinctive field hits (10) |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `whisper-tiny.en` | 1.2 s / **2.5 s** | 1.2 s / **5.1 s** | **0.23×** | **~4.7 min** | **13%** | **8 / 10** |
| `whisper-base.en` | 1.5 s / **4.8 s** | 1.5 s / **10.0 s** | **0.46×** | **~9.1 min** | **8.7%** | **9 / 10** |
| `whisper-small.en` | 3.0 s / **14.4 s** | 2.9 s / **29.0 s** | **1.33×** | **~26.6 min** | **10.9%** | **9 / 10** |

Watch-50 tiny JFK was **4.35 s** unthrottled / **17.5 s** at 4× CPU (cold). This run is a warm WASM cache; use watch-50 for the phone analog.

### Field-word score (substring, case-insensitive)

Truth: *Last stop, the loading dock. One PTZ Camera, outdoor rated. This is IDF-3. All new runs are Cat6A. Cameras are Verkada. Conference Room 304 needs a Wireless Access Point. Put a Card Reader on Stair B and a Fixed Dome Camera at the Lobby entrance.*

| Term | tiny.en | base.en | small.en |
| --- | --- | --- | --- |
| PTZ | PTZ | PTZ | PTZ |
| IDF-3 | IDF3 | IDF3 | IDF3 |
| Cat6A | CAT 6A | CAT6A | CAT 6A |
| **Verkada** | **Vercada** | **Vercata** | **Vercotta** |
| Conference Room 304 | yes | yes | yes |
| Wireless Access Point | yes | yes | yes |
| Card Reader | yes | yes | yes |
| Stair B | yes | yes | yes |
| Fixed Dome | **fixed-tone** | fixed dome | fixed dome |
| Lobby | yes | yes | yes |

None of the three got **Verkada**. Tiny uniquely mangled **Fixed Dome** → *fixed-tone*. Base is the accuracy win on this clip (WER 8.7%, 9/10) at **2×** tiny time and still faster than realtime. Small.en **fits** (~244 MiB quantized) but is **slower than realtime** here and does not recover the brand name.

$0 takeaway: browser **base.en** after the walk is the next size up that actually helps field words. Small is not worth the extra ~17 min on a 20 min walk for this vocabulary. Cloud `gpt-transcribe` stays **$2.70/user/mo** until one of these (or the unshipped `whisper-cli` pack) is on.

Raw: `watch-51-followons.json`, `watch-51-whisper-models.json`.
