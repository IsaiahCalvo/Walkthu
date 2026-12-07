# Watch cycle 5 — hosted max_rows / R2 from public docs

`origin/master` still `e2712a0f`. No #759–#821 fix. #811 still open (04:41). Nightly still has no `e2712a0f` (~1 hour after merge).

No dashboard sign-in. No live API against Walkthru.

## max_rows (#803)

Repo `supabase/config.toml` line 18: `max_rows = 1000` under `[api]`.

That file configures **local** `supabase start` only. Hosted PostgREST `max_rows` is a project Data API setting / Management API `GET .../postgrest` (`max_rows`). Default on new projects is 1000. Live Walkthru value was not readable here.

Client `.range()` does not lift the server cap. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7473343121

## R2 (#813 $ line)

Repo: `docs/R2-STORAGE.md`, `apps/web/src/lib/r2/r2-reads.ts`. Reads after Storage RLS. `R2_READS=on` is a Pages env. First read of a path is still Supabase; later reads use R2 when the copy matches. Walkthru self-caps at 1.5 million Class B / 31 days.

[Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/) 2026-12-07:

| | |
| --- | --- |
| Egress | Free |
| Class B | $0.36 / million (10 million free / month / account) |
| Storage | $0.015 / GB-month (10 GB free) |

Pass-5 **~$2.3 / ~$23** assumed Supabase Storage egress. That holds for first copy, R2 miss, or `R2_READS` off. Repeat carousel loads with R2 on are **$0 egress**. Class B is per GET, so 8 thumbs vs 8 originals is the same request count.

Thumbs still save ~1,500 KiB → ~20 KiB on the wire. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7473343076

Live `R2_READS` / hit-rate: not confirmed (dashboard). No new issue.
