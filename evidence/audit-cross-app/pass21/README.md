# Pass 21 — Walkthru share live/revoke, Plot sharing, org across apps

Local only. 2026-12-10. Survey `c27c2d7c6` Plot `2671aee1f` Walkthu `29e3048e6`.
Testers: Olive Owner, Eddie Editor, Vera Viewer on local e2e Supabase. No production writes. Harness clean.

## Walkthru share
- Tabs: Public link, Invite by email, Guest edit.
- Public view link created (`/shared/<token>`). Guest edit Create link: **Could not make a guest link.**
- Invite Vera viewer + Eddie editor. Email: app address isn't set up; rows still written. Opening the walk does **not** set `accepted_at`. Eddie (editor) sees **View only**.
- Cause: `walkthru.claim_my_walkthrough_shares()` wraps `public.claim_my_walkthrough_shares()` which updates `public.walkthrough_shares` — that table does not exist (rows live in `walkthru.walkthrough_shares`).
- Owner comment posted (SQL 1→2). Viewer/public canvas did not show the new comment live or after reload with the comments rail closed.
- Owner Node click did not persist a second pin (SQL stayed 1).
- Revoke Eddie invite + public link: **session stays open** (~6s). Reload: Eddie **Walkthrough not found**; public **This page isn't here**. Same pattern as Survey #2458.

## Plot
- No Share/invite in the app. File menu is on the open sheet, not the landing card.
- Second context opening `?plot=P12Pass12Job/P12Pass12Plot.plt` on the same local origin loads the owner's job (`/api/plots` lists it). No sign-in. Plot jobs are the machine's folder, not an account.

## Org
- Survey: Olive created **P21 Audit Co 307e**, invited Eddie, Eddie joined (2 of 3 seats).
- Walkthru Settings: no Company tab; org name does not appear. Eddie Home: **No documents yet** (Olive's walk not listed). Walk `organization_id` is null.
- Plot: no company/org UI; landing still shows the local RECENT job.
- Survey P13 set to Everyone in company (viewer). Eddie already had an invite collab. Company sync did **not** add an `access_source=company` row. After removing the invite row, Eddie lost P13 and only saw E2E Sample Project. Seed untouched. Throwaway org deleted; P13 `company_id`/`company_access` cleared via `survey.project_access`.

## Cleanup
- Testers still present. Seed project/walk untouched. Harness reverted (never patched this pass). Walk shares revoked. Org gone.
