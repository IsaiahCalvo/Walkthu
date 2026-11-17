# Survey's colour picker and quick colour discs

Copied as-is from the Survey repo (`src/`, commit 526962f, Nov 17 2026) so
Walkthru's colour controls are Survey's own (KAL-784). Folder layout matches
Survey's, so the relative imports are unchanged.

Only `components/Tooltip.jsx` is Walkthru's: a stand-in that hands back
`data-tip` props for Walkthru's tooltip host.

The parts read Survey's colour names (`--surface-2`, `--text-1`, `--hover`,
...). `src/app/globals.css` maps those names onto Walkthru's own colours.

To update: copy the same files from Survey again. Don't edit them here.
