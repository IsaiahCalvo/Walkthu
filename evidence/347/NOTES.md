# Walkthu #347: Home list counts are wrong: nodes and photos inflated, uploaded node audio shows as "—"

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/347
State when backfilled: closed

## What went wrong

The home row showed **Nodes 27**, **Photos 8**, **Audio "—"**. Inside the walk the counts were 14 nodes, 4 photos, and 1 audio file.

## Evidence / likely cause

Home reads `get_walkthrough_home_summary` from `apps/web/src/lib/walkthrough-read-model/list.ts`. The RPC (last rewritten in `supabase/migrations/20260530113000_walkthrough_home_summary_pagination.sql`) counts:

- **nodes:** `count(*)` from `nodes` where `deleted_at is null` (no join to floor-asset versions in this SQL).
- **photos:** `count(*)` from `media_assets` where `kind = 'photo'` and `deleted_at is null`.
- **audio:** `sum(duration_ms)` from `audio_recordings` where `ended_at is not null`. The list then formats that with `fmtDuration` in `apps/web/src/components/upload/home/home-formatters.ts`, which returns **"—" when `ms < 1000`**.

Uploaded node audio is a media file, not an `audio_recordings` row with `ended_at` / `duration_ms`, so Audio stays "—" even when a file is attached. That part is explained by the query.

The 2× photos (8 vs 4) and near-2× nodes (27 vs 14) are not explained by a floor-asset join in this SQL. Two leads to check:

1. Client deltas in `apps/web/src/components/upload/home-stats.ts` (`walkthrough.homeStatDeltas.v1`) applied on top of server totals that already include the new rows after a same-session place/upload.
2. Extra `media_assets` / `nodes` rows (for example a preview stored as `kind = 'photo'`).

The list layout prints the raw `nodes` / `photos` numbers and `fmtDuration(audioMs)` (`walkthrough-card.tsx`).

## What it should do

Nodes 14, Photos 4, Audio shows the uploaded clip (or its duration).

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
