# Watch cycle 3 — #732 landed; idle Home heap at T+14 min

## Master

`ea1562ff` → `e2712a0f` [KAL-906 Walkthru phone app: follow Survey's phone layout (#732)](https://github.com/IsaiahCalvo/Walkthu/pull/732).

17 files, all under `apps/mobile`. Web dist / Home bundle unchanged.

## #804 before / after

Not a tree-shake. Barrel import `from "lucide-react-native"` remains.

| | Unique lucide icons | Geist files in `useFonts` |
| --- | ---: | ---: |
| `ea1562ff` | 27 | 5 (`400/500/600` + mono `400/500`) |
| `e2712a0f` | 30 | **6** (+ `Geist_700Bold`) |

Added icons: `LogOut`, `Plus`, `Redo2`, `Undo2`. Removed: `Ellipsis`.

Hermes bytecode was not re-exported this cycle. Comment on [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804#issuecomment-7472637670). Issue stays open.

No other #759–#821 files in the diff.

## Nightly / PRs

- Nightly has **no** deployment for `e2712a0f` yet. Latest `target=production` Nightly is still `ea1562ff`. Latest READY overall is `qa-evidence` `75961e30`. #817 open.
- [#811](https://github.com/IsaiahCalvo/Walkthu/pull/811) still open (04:41).

## Idle Home heap (in progress)

Same `vite preview` tab as cycle 2. Samples every 2 minutes. No sign-in, no clicks.

| elapsed | JS heap used | DOM nodes | listeners | req / bootstrap |
| ---: | ---: | ---: | ---: | ---: |
| 1 s | 4,034,236 | 307 | 178 | 16 / 1 |
| 2 min | 3,360,964 | 126 | 172 | 16 / 1 |
| 4 min | 3,363,420 | 126 | 172 | 16 / 1 |
| 14 min | 3,369,520 | 126 | 172 | 16 / 1 |

After the first GC, heap grows **~1.2 KiB per 2 min**. Network is frozen (no extra bootstrap polls). Not a leak. No issue.

Raw: `heap-idle-home.jsonl`. Sampler runs until ~05:31.
