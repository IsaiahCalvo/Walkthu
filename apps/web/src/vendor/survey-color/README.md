# Survey's colour picker and quick colour discs

Copied from the Survey repo (`src/`, brought up to date Dec 22 2026) so
Walkthru's colour controls are Survey's own (KAL-784). Folder layout matches
Survey's, so the relative imports are unchanged.

Only `components/Tooltip.jsx` is Walkthru's: a stand-in that hands back
`data-tip` props for Walkthru's tooltip host.

Two files carry a few lines of Walkthru's own, so the nightly copy job does not
take this folder yet: `components/dismissRules.js` (Walkthru's hit targets and
`registerBarePageProbe`) and `styles/swatches.css` (the white disc in the light
look, the ring's colour name).

The parts read Survey's colour names (`--surface-2`, `--text-1`, `--hover`,
...). `src/app/globals.css` maps those names onto Walkthru's own colours.

To update: copy the same files from Survey again and keep those lines.
