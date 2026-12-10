# Watch window 6 cycle 5 — Hosting cost per active user

`origin/master` still **`29e3048e`**. Nightly READY of that SHA. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No dashboards.

Prices fetched 2026-12-10: Cloudflare Workers, Supabase Pro, Deepgram Nova-3. OpenAI `gpt-transcribe` **$0.0045/min** from code (`PRICE_PER_MINUTE`, checked 2026-12-01) and LiteLLM 2026-12-09; the public pricing page today lists live transcribe ($0.017/min) and not the file model.

## Model

One signed-in active user, 30 days:

- 2 Home loads + 1 walk / day
- 20 min cloud transcription / walk (field walk; sold Pro 50 still caps **2 h/month**)
- 8 photos, signed URL churn every ~5 min → **7** photo GETs while the walk is open
- Comments rail on: 1 realtime channel, **2.4** frames/min idle
- Cloud AI **on**, `OPENAI_API_KEY` set. Dual-pass **off**. AssemblyAI compare **off**.
- Home cards: `loading="lazy"` → ~**10** visible `/preview` Functions, not 50

`transcribeWithCloudProviders` still tries **OpenAI first**. Nova-3 pay-as-you-go is **$0.0048/min**.

## Per active user / month (variable)

| Line | Count | $ at 1 user | 10 DAU | 100 DAU | Already filed |
| --- | ---: | ---: | ---: | ---: | --- |
| OpenAI `gpt-transcribe` | 600 min | **$2.70** | $27 | $270 | default path; dual-pass extra is #766 |
| Notes `gpt-6-luna` | 30 jobs | **~$0.11** | $1.10 | $11 | bench 0.06¢ / 3.4 min |
| Dual-pass diarize (off) | 0 | **$0** | $0 | $0 | **+$12** if turned on |
| CF Pages static | hashed assets, 1y | **$0** | $0 | $0 | unlimited static |
| CF Functions | ~11,580 invokes | **$0** | 3.9k/day | 39k/day | Free 100k/day to **~259 DAU** |
| Supabase Pro egress (1.5 MiB photos) | ~2.5 GB | **$0** | 25 GB | 246 GB | 250 GB include |
| Supabase Pro egress (2.57 MiB lab JPEG) | ~4.2 GB | **$0** | 42 GB | 422 GB → **~$15** over | $0.09/GB after include |
| Storage bytes | ~0.36 GB kept | **$0** | 3.6 GB | 36 GB | 100 GB include |
| Realtime messages | ~1,440 | **$0** | 14k | 144k | 5 M include |
| **Variable total (typical)** | | **~$2.81** | **~$28** | **~$281** | almost all STT |

Pro floor **$25/mo** (first Micro included): **$2.50/user** at 10 DAU, **$0.25** at 100 DAU.

Sold Walkthru Pro 50 is **$12/user** with **2 h** cloud transcription. 2 h × $0.0045 = **$0.54** API. The uncapped 20 min/day model (**10 h/month**) is above that cap.

## Function split (~11,580 / user / month)

| Path | Invokes | Share |
| --- | ---: | ---: |
| Transcription poll 4 s (#769) | 9,000 | **78%** |
| Photo storage proxy if R2 misses (#762) | 1,680 | 15% |
| Home ~10 × 300 KiB previews, lazy (#853) | 600 | 5% |
| `asset-urls` during a 20 min walk (#868) | 150 | 1% |
| Manifest + bootstrap (#759) | 150 | 1% |

Free 100k/day breaks around **~259 DAU** if everyone transcribes 20 min (was ~200 with eager Home). Workers Paid is **$5 + 10 M** requests; even 1,000 DAU is about **$1** of extra requests after include. Static assets are free.

R2 Standard storage list price rises to **$0.0185 / GB-month** on 2027-01-01 (existing PAYG 2027-03-15). R2 **egress is still $0**. Class B reads stay noise.

## Cheapest changes (same order)

1. **Do not turn on** `WALKTHROUGH_OPENAI_TIMING_MODEL` or `WALKTHROUGH_ASSEMBLYAI_COMPARE`. Dual-pass is **~$12/user/mo** (#766). Compare doubles STT.
2. Keep using one cheap STT. `gpt-4o-mini-transcribe` is **$0.003/min** (save **~$0.90/user/mo**). Bench WER was similar without hints.
3. Thumbs (#813) still do not save $ until egress passes 250 GB. At **2.57 MiB** originals that is **~100 DAU** (**~$0.15/user** overage). Typical 1.5 MiB stays inside include at 100 DAU.
4. Stop the 4 s AI-job poll (#769) before you worry about CF $. It is **78%** of Function count and the first thing that would push Free over 100k/day.
5. Nightly is master-only (#817 closed). Evidence pushes no longer burn a READY Nightly.

Do not chase: Postgres, empty `pdf-lib` writes, CF Functions $ at 10/100 DAU.

Raw: `watch-49-cost.json`
