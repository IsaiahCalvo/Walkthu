# Watch cycle 6 — verify still 4 s; #811 does not pack PDF.js

`origin/master` still `e2712a0f`. Nightly still has no deployment for that SHA. #811 still open (last touch 04:41).

## #818 after the phone-layout merge

Master push `e2712a0f` at 05:12 UTC:

| Workflow | Run | Wall | Conclusion |
| --- | --- | ---: | --- |
| verify | 47754507771 | 4 s (05:12:04 → 05:12:08) | failure |
| supabase-advisor | 47754507822 | 3 s | failure |

Same pair still fires on every push. No path filter. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/818#issuecomment-7473710923

## #811 vs #761

PR files: 23, all `apps/web/src/components/upload/**`. Empty diff on `vite.config.ts`, `SpaApp.tsx`, `spa/pages.tsx`.

- OneDrive picker already `next/dynamic` on this branch (comment in `home-index.tsx`: “Loaded only when someone opens it”).
- PDF thumbs: `walkthrough-thumbnail.tsx` still `await import("./pdf-thumbnail-renderer")` — identical on `master`.

Merging #811 should not add vendor-editor / vendor-pdfjs to Home. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7473710964

No new issue.
