# Watch window 3, cycle 6 — Storage RLS indexes vs 7 exists (#821)

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.

Probe: read the live Storage SELECT policy and every `storage_path` index in `supabase/migrations`. No local Postgres this tick.

## Policy still does 7 `exists`

`private.current_user_can_read_walkthrough_storage_object` (last replaced in `20260714060852`) ORs seven lookups by exact path:

| Table | Path column | Index in migrations |
| --- | --- | --- |
| `floor_assets` | `storage_path` | **unique** (phase 1) |
| `media_assets` | `storage_path` | **unique** (phase 1) |
| `audio_recordings` | `storage_path` | **unique** (kept after nullable) |
| `transcripts` | `storage_path` | `transcripts_storage_path_exact_idx` |
| `tts_assets` | `storage_path` | **unique** |
| `movement_paths` | `path_storage_path` | `movement_paths_storage_path_exact_idx` |
| `node_types` | `icon_storage_path` | `node_types_icon_storage_path_exact_idx` |

There is no missing `media_assets.storage_path` index. All seven already have an equality index. The remaining cost is **seven sequential `exists` per signed path**, not seq scans.

Paths already look like `{ownerId}/walkthroughs/{walkthroughId}/…` (share-asset tests). Parsing the walkthrough id and checking `current_user_can_read_walkthrough` once would skip the seven probes. Do not close #821. Not a top-15 row.

`_routes.json` still sends `/storage/v1/object/sign/walkthrough-assets/*` through the Pages Function (#762).
