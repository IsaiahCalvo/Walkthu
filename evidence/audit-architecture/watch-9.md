# Watch cycle 9 — Cloudflare Pages shipped master; Nightly did not

`origin/master` still `e2712a0f`. #811 unchanged (04:41). No commit in #759–#821.

## Probe: GitHub checks vs Nightly for the same SHA

GitHub check runs on `e2712a0f`:

| Check | Conclusion | When |
| --- | --- | --- |
| Cloudflare Pages | **success** | 05:14 UTC |
| npm verify:lint | failure (4 s, billing-blocked, #818) | 05:12 UTC |
| Supabase advisor | failure (3 s, #818) | 05:12 UTC |

Cloudflare preview https://188cc06d.walkthru-ey6.pages.dev/ — GET `/` **200**, **2,650 B**, `app-BQeNwd4v.js`, still modulepreloads `vendor-editor` + `vendor-pdfjs`.

Vercel `walkthu-nightly` `sha=e2712a0f`: **0** deployments (~2.1 h later). Latest READY still `qa-evidence` `75961e30`.

Repo `vercel.json` sets `git.deploymentEnabled` to master only. Nightly still builds every evidence push, so the project is not using that file (or overrides it).

Comment: https://github.com/IsaiahCalvo/Walkthu/issues/817#issuecomment-7474881004

No new issue. Top-15 unchanged.
