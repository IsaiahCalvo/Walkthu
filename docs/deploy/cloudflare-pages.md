# Run Walkthru on Cloudflare Pages

Walkthru's stable Vercel project stopped taking new builds after `vercel.json`
switched to the Vite output (#459): walkthru.tools still serves the last good
Vercel build, but nothing merged since reaches it. Cloudflare Pages runs the
Vite app and its API (`apps/web/functions`) on the free plan, so moving there
gets `master` shipping again.

Keep the Vercel project live until the Cloudflare copy is tested. Moving
walkthru.tools keeps the same address, so nobody's sign-in or work is lost.

## 1. Stable project

This project already exists: Cloudflare Pages project `walkthru`, connected to
`IsaiahCalvo/Walkthu`, building every `master` push to
https://walkthru-ey6.pages.dev (the "Cloudflare Pages" check on each commit).
Check its settings against this table; to start over, use Workers & Pages >
Create > Pages > Connect to Git.

| Setting | Value |
| --- | --- |
| Project name | `walkthru` (it builds fine though `apps/web/wrangler.toml` says `walkthru-web`) |
| Production branch | `master` |
| Root directory | `apps/web` |
| Build command | `cd ../.. && npm ci && npm run build` |
| Build output directory | `dist` (also set by `pages_build_output_dir`) |
| Preview branches | None (each preview build counts toward the 500 a month) |

`apps/web/wrangler.toml` sets the compatibility date and `nodejs_compat`.
`functions/[[path]].ts` serves the API; `public/_routes.json` keeps every other
request on static files, so the 100,000 free Functions requests a day go only to
`/api/*`, `/auth/callback`, the manifest and the storage proxy.

### Variables and secrets

Add these under Settings > Variables and Secrets, for Production. Values are
needed at build time (anything starting `NEXT_PUBLIC_`) and at run time, and
Pages gives both to the build and the Functions.

Use **Encrypt** for every value marked secret.

| Name | Where the value comes from | Secret |
| --- | --- | --- |
| `NODE_VERSION` | `22` | |
| `SKIP_DEPENDENCY_INSTALL` | `1` (the build command runs `npm ci` from the repo root) | |
| `NEXT_PUBLIC_APP_URL` | `https://walkthru.tools` | |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Walkthru project > Settings > API | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Same page, publishable key | |
| `NEXT_PUBLIC_SUPABASE_DB_SCHEMA` | `walkthru` | |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe (Walkthru account) > Developers > API keys | |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase > Settings > API, service role key | yes |
| `STRIPE_SECRET_KEY` | Stripe > Developers > API keys | yes |
| `STRIPE_WEBHOOK_SECRET` | Stripe > Webhooks > the walkthru.tools endpoint (`/api/stripe/webhook`) | yes |
| `STRIPE_PRO_PRICE_ID`, `STRIPE_PRO_50_PRICE_ID`, `STRIPE_PRO_75_PRICE_ID`, `STRIPE_PRO_100_PRICE_ID`, `STRIPE_PRO_150_PRICE_ID`, `STRIPE_ENTERPRISE_PRICE_ID`, `STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID`, `STRIPE_ENTERPRISE_AI_USAGE_EVENT_NAME` | Stripe > Product catalog (same values as on Vercel) | |
| `R2_ENDPOINT`, `R2_BUCKET`, `R2_READS` | Cloudflare > R2 (same values as on Vercel) | |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Cloudflare > R2 > Manage API tokens (a new token is fine) | yes |
| `OPENAI_API_KEY` | OpenAI dashboard | yes |
| `BREVO_API_KEY` | Brevo > SMTP & API | yes |
| `INVITE_EMAIL_FROM`, `ALERT_EMAIL_TO` | Same as on Vercel | |
| `AUTH_OAUTH_PROVIDERS` | `google,azure` | |
| `WALKTHROUGH_CLOUD_AI_ENABLED` | `true` | |
| `WALKTHROUGH_NOTES_PROVIDER` | `openai` | |
| `WALKTHROUGH_DEVELOPER_EMAILS` | Same as on Vercel | |
| `CLEANUP_PROFILE` | `small` (keeps audio cleanup inside the 50-subrequest limit) | |
| `CRON_SECRET` | A new random string; the same value goes on the cron Worker | yes |

Vercel can't show values it stores as sensitive, so each one is copied from
its source rather than from Vercel.

### Test on `walkthru-ey6.pages.dev`

1. Home page and a deep link both load.
2. Sign in with email and with Google; Supabase Auth must list
   `https://walkthru-ey6.pages.dev` as an allowed redirect for this test.
3. Open a walkthrough, upload a photo, play audio (R2 and the storage proxy).
4. Choose a paid plan: it should open Stripe's own checkout page. Cancel there.
5. `GET /api/internal/crash-summary` without the secret returns 401.

### Switch walkthru.tools

1. Pages project > Custom domains > add `walkthru.tools` (and `www` if used).
2. Update the DNS record Cloudflare asks for. The site moves when DNS does.
3. Re-run the tests above on walkthru.tools, then remove the domain from the
   Vercel project.

## 2. Cron Worker

Pages can't run scheduled jobs. `workers/cron` calls the two nightly routes:

```sh
npx wrangler deploy --config workers/cron/wrangler.toml
npx wrangler secret put CRON_SECRET --config workers/cron/wrangler.toml
```

Deploy it after walkthru.tools points at Pages, since it calls that address.

## 3. Nightly project

Nightly is the same `master` build with the nightly flags. Make a second Pages
project from the same repo with the same build settings, named
`walkthru-nightly`, and the stable project's variables plus:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_RELEASE_CHANNEL` | `nightly` |
| `NEXT_PUBLIC_APP_URL` | `https://walkthru-nightly.pages.dev` |
| `WALKTHROUGH_NIGHTLY_TESTER_EMAILS` | The testers' emails, comma separated |

Leave `CRON_SECRET` off Nightly so only the stable site runs the nightly jobs,
and add `https://walkthru-nightly.pages.dev` to Supabase Auth's allowed
redirect URLs. Both projects build on every `master` push, about 60 builds a
month each at today's pace, well inside the free 500.
