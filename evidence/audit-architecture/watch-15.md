# Watch window 2, cycle 5 — Hosting cost per active user

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). No #759–#839 architecture close.

No live sign-in. No dashboards. Prices from code comments (OpenAI, 2026-12-01) and public pages fetched 2026-12-07 (Cloudflare Workers, Supabase Pro, Deepgram Nova-3).

## Model

One signed-in active user, 30 days:

- 2 Home loads + 1 walk / day
- 20 min cloud transcription / walk (field walk; Pro 50 caps at **2 h/month**)
- 8 photos × 1.5 MiB, signed URL churn every ~5 min → **7** photo GETs while the walk is open
- Comments rail on: 1 realtime channel, **2.4** frames/min idle
- Cloud AI **on**, `OPENAI_API_KEY` set (notes + STT). Dual-pass **off**. AssemblyAI compare **off**.

Code path: `transcribeWithCloudProviders` tries **OpenAI first** when the key exists (`cloud-transcription-providers.ts`). Docs still say Deepgram is primary. Pay-as-you-go Nova-3 is **$0.0048/min**; `gpt-transcribe` is **$0.0045/min**. Same order of magnitude.

## Per active user / month (variable)

| Line | Count | $ at 1 user | 10 DAU | 100 DAU | Already filed |
| --- | ---: | ---: | ---: | ---: | --- |
| OpenAI `gpt-transcribe` | 600 min | **$2.70** | $27 | $270 | default path; dual-pass extra is #766 |
| Notes `gpt-6-luna` | 30 jobs | **~$0.11** | $1.10 | $11 | bench 0.06¢ / 3.4 min |
| Dual-pass diarize (off) | 0 | **$0** | $0 | $0 | **+$12** if turned on |
| CF Pages static | hashed assets, 1y | **$0** | $0 | $0 | unlimited static |
| CF Functions | ~13,800 invokes | **$0** | 4.6k/day | 46k/day | Free 100k/day to ~200 DAU |
| Supabase Pro egress | ~2.5 GB | **$0** | 25 GB | 246 GB | 250 GB include, then $0.09/GB |
| Storage bytes | ~0.36 GB kept | **$0** | 3.6 GB | 36 GB | 100 GB include |
| Realtime messages | ~1,440 | **$0** | 14k | 144k | 5 M include |
| **Variable total** | | **~$2.81** | **~$28** | **~$281** | almost all STT |

Pro floor **$25/mo** (first Micro included): **$2.50/user** at 10 DAU, **$0.25** at 100 DAU.

Sold Walkthru Pro 50 is **$12/user** with **2 h** cloud transcription. 2 h × $0.0045 = **$0.54** API. The uncapped 20 min/day model (**10 h/month**) is above that cap.

## Function split (~13,800 / user / month)

| Path | Invokes | Share |
| --- | ---: | ---: |
| Transcription poll 4 s (#769) | 9,000 | 65% |
| Home 50 × 300 KiB previews (#853) | 3,000 | 22% |
| Photo storage proxy (#762) | 1,680 | 12% |
| Manifest Function (#759) | 90 | <1% |

Free 100k/day breaks around **~200 DAU** if everyone transcribes 20 min. Workers Paid is **$5 + 10 M** requests; even 1,000 DAU is about **$1** of extra requests after include. Static assets are free.

## Cheapest changes (do in this order)

1. **Do not turn on** `WALKTHROUGH_OPENAI_TIMING_MODEL` or `WALKTHROUGH_ASSEMBLYAI_COMPARE`. Dual-pass is **~$12/user/mo** at this model (#766). Compare doubles STT.
2. Keep using one cheap STT. `gpt-4o-mini-transcribe` is **$0.003/min** (save **~$0.90/user/mo**). Bench walk WER was similar without hints, worse with hints.
3. Thumbs (#813) still cut **~1,500 KiB → ~20 KiB** per visible photo. On Pro they do **not** save $ until egress passes 250 GB (~100 DAU of originals). R2 reads stay $0.
4. Stop the 4 s AI-job poll (#769) before you worry about CF $. It is most of the Function count and the first thing that would push Free over 100k/day.
5. Nightly on every `qa-evidence` push (#817) is Vercel minutes, not per-user.

Do not chase: Postgres, empty `pdf-lib` writes, CF Functions $ at 10/100 DAU.

Raw: `watch-15-cost.json`
