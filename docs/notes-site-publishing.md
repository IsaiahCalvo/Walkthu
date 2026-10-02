# Update the same Walkthru demo Site

Site ID: `appgprj_6ac02a39e5908191aa57bea71b2bb707`.
Stable URL: https://walkthru-notes-canvas.isaiahcalvo123.chatgpt.site
Audience: public, explicitly approved by Isaiah on October 2, 2026.

## Source and hosting

GitHub `IsaiahCalvo/Walkthu`, branch `codex/notes-canvas-cloud-handoff`, is the source of record. The Site has a separate managed Git remote. Never point the Walkthru origin at that remote or push the full private app into the public Site checkout.

1. Read the installed Sites hosting skill and get this same Site. Do not create a new Site or here.now URL.
2. Check out the GitHub branch. Build the lab with `npm run build --prefix scratchpad/blocksuite-lab` if its source changed or dist is missing.
3. Run `python3 scripts/prepare-notes-site.py`. This clears and rebuilds the ignored study `dist/` folder, includes the BlockSuite build, and creates readable `/cloud-handoff.html` and raw `/cloud-handoff.md` from the canonical handoff in docs.
4. Obtain a fresh Sites source-write credential for this Site through its connector. Keep it in memory and hidden stdin only; never in Git, shell arguments, env files, or public assets.
5. Open the existing managed source checkout using the skill's `site-workflow.mjs` without archivePath; retain the returned source object. Sync only `.openai/hosting.json` and the prepared `dist/` folder to that checkout. Remove stale assets.
6. Run `site-workflow.mjs` in that separate checkout with the returned source, credential, remaining checks/build commands and absolute archivePath. Plain static HTML needs no build there. The script pushes the Site source and packages the exact commit.
7. Call `sites_save_site_version` with its returned project_id, full commit_sha and archive. Then `sites_deploy_site_version` with the exact saved version ID. Poll `sites_get_deployment_status` until succeeded; failure is not a publish.
8. Preserve the public audience. Update the GitHub source branch and handoff with real evidence. All later publishes update this same URL.

The exact plugin root and credential expire/change between agents. Discover the installed skill rather than copying a local absolute path or old token. Site publishing is explicit; saving a GitHub commit does not deploy the Site. No automatic GitHub-to-Site pipeline has been configured. The URL stays fixed; each update still needs a publish.

## Secrets and test data

This static demo has no server secrets, billing, auth, email, Supabase sync or cross-device saved documents. BlockSuite sample edits persist only in the browser's local storage. QA creates local sample edits in its own bundled headless browser. Do not publish private app env files, credentials, private Claude session logs, or personal browser state.

Cloud setup and current limits: `docs/notes-canvas-cloud-handoff.md`.
