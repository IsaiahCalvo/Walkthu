# Final Deployment Checklist

Use this before the app goes public. Keep it updated when billing, AI, Supabase, or hosting changes.

When asking "what is left?", start with the next unchecked item in the Roadmap Order section. The order is meant to build momentum: first make the production foundation real, then prove billing and AI, then harden limits, then build team/Enterprise features.

## Roadmap Order

### 1. Production Foundation

- [ ] Decide final production host, currently likely Vercel.
- [ ] Create or confirm the production Vercel project.
- [ ] Run `npm run check:vercel` and manually upgrade the Vercel CLI if it is
  below the documented minimum.
- [ ] Set every production env var in Vercel.
- [ ] Confirm `NEXT_PUBLIC_APP_URL` points to the production domain.
- [ ] Confirm `.env.local` stays local only and no secrets are committed.
- [ ] Run `npm run build -w @walkthrough/web` before every production deploy.

Why first: nothing else can be trusted until the deployed app, env vars, and production URL are stable.

### 2. Supabase Production Readiness

- [ ] Confirm the production Supabase project is the intended project.
- [ ] Link the repo to production Supabase with `supabase link --project-ref <project-ref>`.
- [ ] Review pending migrations before pushing.
- [ ] Run `supabase db push` against production.
- [ ] Confirm `billing_plan_requirements` has all current plan rows.
- [ ] Confirm auth redirect URLs include the production domain.
- [ ] Confirm RLS and storage policies are still correct.
- [ ] Confirm developer accounts are controlled through app metadata or `WALKTHROUGH_DEVELOPER_EMAILS`.
- [ ] Confirm the Supabase service role key is server-only.

Why second: auth, plans, storage, and server permissions depend on Supabase being correct.

### 3. Stripe Production Readiness

- [ ] Recreate or copy test Stripe products/prices into live mode.
- [ ] Create live Pro 50, Pro 75, Pro 100, and Pro 150 monthly prices.
- [ ] Create live Enterprise monthly per-seat price.
- [ ] Create live Enterprise dynamic AI usage meter and $0.01/unit metered price.
- [ ] Confirm Enterprise checkout enforces minimum 3 seats.
- [ ] Add all live Stripe price IDs to Vercel.
- [ ] Create the production Stripe webhook endpoint.
- [ ] Add the production webhook secret to Vercel.
- [ ] Verify checkout updates Supabase Auth `app_metadata.account_plan`.
- [ ] Verify checkout updates Supabase Auth `app_metadata.billing_plan_id`.
- [ ] Verify cancelled, deleted, unpaid, or failed subscriptions downgrade access correctly.

Why third: paid access depends on Stripe and Supabase agreeing on the same plan.

### 4. Cloud AI And Transcription

- [ ] Keep `WALKTHROUGH_CLOUD_AI_ENABLED=false` and `WALKTHROUGH_DISABLE_CLOUD_AI=true` until staging verification passes.
- [ ] Add the owner/server `DEEPGRAM_API_KEY` locally for testing.
- [ ] Add the owner/server `DEEPGRAM_API_KEY` in Vercel.
- [ ] Add `ASSEMBLYAI_API_KEY` locally and in Vercel only if fallback is approved.
- [ ] Keep `WALKTHROUGH_ASSEMBLYAI_COMPARE=false` unless a separate QA spend budget is approved.
- [ ] Keep `WALKTHROUGH_OPENAI_SCHEMA_FALLBACK_ENABLED=false` unless OpenAI fallback spend is approved.
- [ ] Set provider dashboard budgets/quotas for Deepgram, AssemblyAI, Gemini, and OpenAI before enabling cloud AI.
- [ ] Configure app safety caps: active jobs, hourly jobs, daily transcription seconds, meeting-notes chars, and TTS chars.
- [ ] Configure `WALKTHROUGH_FFPROBE_BIN` so cloud STT verifies uploaded audio duration before paid provider calls.
- [ ] Turn on `WALKTHROUGH_CLOUD_AI_ENABLED=true` only after migrations, staging tests, and provider budgets are complete.
- [ ] Confirm users never enter or see provider API keys.
- [ ] Confirm cloud transcription uses Deepgram Nova-3 first and AssemblyAI Universal-2 only as fallback/QA.
- [ ] Confirm cloud meeting intelligence uses the selected server model.
- [ ] Test noisy walkthrough audio end-to-end.
- [ ] Confirm output includes raw transcript, cleaned transcript, summary, talking points, action items, and next steps.
- [ ] Confirm Free cloud transcription limit: 60 minutes/month, 30 minutes max each.
- [ ] Confirm Pro tier cloud limits match the selected tier.
- [ ] Confirm Enterprise cloud transcription is contract/unlimited in the app and dynamic AI usage is metered separately.

Why fourth: AI is valuable, but it depends on production auth, billing tier, and plan limits first.

### 5. Limit Enforcement Audit

- [ ] Audit every Free restriction and confirm it is enforced server-side.
- [ ] Audit every Pro-only feature and confirm it is enforced server-side.
- [ ] Audit every Enterprise-only feature and confirm it is enforced server-side.
- [ ] Confirm frontend UI never acts as the only gate.
- [ ] Confirm storage limits are accurate enough for nested folders and all upload paths.
- [ ] Confirm template limits are enforced for every template creation path.
- [ ] Confirm walkthrough limits are enforced for every walkthrough creation path.
- [ ] Confirm transcription usage cannot be bypassed by direct server action calls.

Why fifth: once paid plans exist, access control has to be real, not just visual.

### 6. Offline Pack / Native Installer

- [ ] Decide the first supported offline target: Windows desktop, iOS, Android, or all later.
- [ ] Build real offline pack install flow for the chosen target.
- [ ] Detect installed vs not installed from the actual device, not a fake toggle.
- [ ] Build uninstall flow or clear instructions where true uninstall is OS-managed.
- [ ] Confirm local Whisper transcription works without internet.
- [ ] Confirm local Gemma meeting intelligence works without internet.
- [ ] Confirm offline pack state appears in Capture and Audio settings.
- [ ] Confirm web does not pretend to install native packs unless that path is actually supported.

Why sixth: offline is important, but it touches native/device work and should come after the web/cloud workflow is stable.

### 7. Enterprise Team System

- [ ] Design team workspace model.
- [ ] Build team invite flow.
- [ ] Build seat assignment flow.
- [ ] Build roles: admin, user, viewer.
- [ ] Build shared walkthrough access.
- [ ] Build team project management.
- [ ] Build audit logs.
- [ ] Build custom branding later if still needed.
- [ ] Connect Stripe seat quantity to real team seats.

Why seventh: Stripe can bill Enterprise now, but real Enterprise value needs team accounts and permissions.

### 8. Final End-To-End Launch Test

- [ ] Before any public launch, test every billing tier end-to-end: Free, Pro 50, Pro 75, Pro 100, Pro 150, Enterprise, and Developer.
- [ ] Sign up as a new Free user.
- [ ] Confirm Free limits work.
- [ ] Upgrade to each Pro tier in Stripe test mode.
- [ ] Confirm each Pro tier updates the app correctly.
- [ ] Upgrade to Enterprise with 3+ seats.
- [ ] Confirm Enterprise updates the app correctly.
- [ ] Create walkthrough.
- [ ] Upload floor plan.
- [ ] Add nodes, photos, video, notes, and audio.
- [ ] Run transcription.
- [ ] Review cleaned transcript, summary, talking points, action items, and next steps.
- [ ] Export or review playback if the feature is present.
- [ ] Run final typecheck, tests, and build.

Why last: this proves the whole product works as one workflow.

## Current Pricing Model

- Free: 2 active walkthroughs, 1 template, 2 GB storage, 60 cloud transcription minutes/month, 30 minutes max per transcription.
- Pro: $12/month or $120/year, 20 cloud transcription hours/month, 2 hours max per transcription, 50 GB.
- Kal Voe Suite: $24/person/month or $240/year, everything in Pro with 100 GB.
- Enterprise: $30/person/month or $300/year, minimum 3 people, 20 cloud transcription hours/month each, 100 GB a person. Set up by hand: write to support@kalvoe.com.
- Pro 75, 100 and 150 are no longer sold (KAL-1047). Their ids stay in the code.
- All plans are sold by kalvoe.com's checkout, on Survey's Stripe account. The prices live in Survey `scripts/pricing.mjs`.
- Developer: internal test account, paid gates unlocked, no Stripe subscription required.

## Supabase

- Confirm production project is linked with `supabase link --project-ref <project-ref>`.
- Run `supabase db push` against production after reviewing pending migrations.
- Confirm `billing_plan_requirements` has rows for `free`, `pro`, `pro_50`, `pro_75`, `pro_100`, `pro_150`, `enterprise`, and `developer`.
- Confirm Enterprise row has `minimum_seats = 3`.
- Confirm RLS remains enabled on all public tables and storage policies.
- Confirm public share links store only token hashes/prefixes, not raw bearer tokens.
- Set production auth URLs and redirect URLs for the deployed domain.
- Set developer accounts in app metadata or `WALKTHROUGH_DEVELOPER_EMAILS`.
- Verify the Supabase service role key is only set server-side, never as `NEXT_PUBLIC_*`.

## Stripe

- Live products/prices were copied into the Walkthrough live Stripe account on
  2026-06-02. The app should use the tiered live price IDs now set in Vercel
  Production.
- Set live env vars:
  - `STRIPE_SECRET_KEY`
  - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
  - `STRIPE_PRO_PRICE_ID`
  - `STRIPE_PRO_50_PRICE_ID`
  - `STRIPE_PRO_75_PRICE_ID`
  - `STRIPE_PRO_100_PRICE_ID`
  - `STRIPE_PRO_150_PRICE_ID`
  - `STRIPE_ENTERPRISE_PRICE_ID`
  - `STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID`
  - `STRIPE_WEBHOOK_SECRET`
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` and the live tier price ID env names exist
  in Vercel Production, but sensitive values cannot be read back by agents.
- `STRIPE_SECRET_KEY` must be verified in Vercel Production as a permanent
  Walkthrough live key with checkout-session and webhook-read permissions. Do
  not use the expiring Stripe CLI `rk_live` key.
- `STRIPE_WEBHOOK_SECRET` exists in Vercel Production but is sensitive, so agents
  cannot read it back. Verify it with a real checkout/webhook smoke test or
  replace it if the Stripe endpoint secret is regenerated.
- Confirm Pro prices are monthly recurring flat-rate prices.
- Confirm Enterprise is a monthly recurring per-seat price.
- Confirm Enterprise dynamic AI usage is a monthly recurring metered price backed by the `walkthrough_enterprise_ai_usage_cents` Stripe meter.
- Confirm checkout enforces Enterprise adjustable quantity minimum 3.
- Production webhook endpoint exists:
  - `https://walkthru.tools/api/stripe/webhook`
- It is subscribed to:
  - `checkout.session.completed`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
- The local Stripe CLI cannot create live checkout sessions or update live
  catalog/webhook records because its live key is restricted. Use the Stripe
  Dashboard or a proper admin/restricted live key for those actions.
- Verify completed checkout updates Supabase Auth `app_metadata.account_plan` and `app_metadata.billing_plan_id`.
- Verify cancelled or unpaid subscriptions downgrade access as expected.

## AI And Transcription

- Users must never enter provider API keys.
- Set owner/server-only cloud AI env vars in production:
  - `DEEPGRAM_API_KEY`
  - `WALKTHROUGH_DEEPGRAM_MODEL`
  - `ASSEMBLYAI_API_KEY`
  - `WALKTHROUGH_ASSEMBLYAI_MODEL`
  - `GEMINI_API_KEY`
  - `WALKTHROUGH_GEMINI_MODEL`
  - `OPENAI_API_KEY` only if the meeting-intelligence schema fallback is enabled.
- Current cloud defaults:
  - Primary transcription: Deepgram `nova-3`
  - Transcription fallback/QA: AssemblyAI `universal-2`
  - Meeting intelligence: Gemini `gemini-2.5-flash`
- Confirm local/offline env vars for desktop testing if needed:
  - `WALKTHROUGH_WHISPER_MODEL`
  - `WALKTHROUGH_WHISPER_DEVICE`
  - `WHISPER_CPP_MODEL`
  - `WALKTHROUGH_LOCAL_LLM_URL`
  - `WALKTHROUGH_LOCAL_LLM_MODEL`
- Confirm Free usage gate: 60 cloud transcription minutes/month, 30 minutes max each.
- Confirm Pro usage gates match the selected Pro tier.
- Confirm offline pack install/uninstall UI does not pretend to install unless the native/local installer is actually wired.
- Test with noisy audio and confirm output includes:
  - Raw transcript
  - Cleaned transcript
  - Summary
  - Talking points
  - Action items
  - Next steps

## Vercel / Hosting

- Confirm local Vercel CLI compatibility:
  - `npm run check:vercel`
  - If it fails because the CLI is old or missing, manually run
    `npm i -g vercel@latest` outside automated agent work.
- Set all production environment variables in Vercel.
- Confirm `NEXT_PUBLIC_APP_URL` is the production URL.
- Confirm no secret keys are committed to git.
- Confirm `.env.local` stays local only.
- Confirm build command works:
  - `npm run build -w @walkthrough/web`
- Confirm production deployment can reach Supabase and Stripe webhooks.
- Confirm Stripe webhook uses the deployed URL, not localhost.

## Billing UX

- Manage Account must show only three main cards:
  - Free
  - Pro
  - Enterprise
- Clicking Pro opens the Pro tier selector.
- Clicking Enterprise opens the Enterprise seat flow.
- Paid checkout should stay embedded in the app when possible.
- Customer billing management can use Stripe portal for payment method, invoices, cancellation, and subscription management.
- Developer accounts should show a developer banner and should not require Stripe.

## Limit Enforcement

- Free account limits must be enforced server-side:
  - Active walkthrough count
  - Template count
  - Storage limit
  - Cloud transcription monthly minutes
  - Max transcription length
- Pro and Enterprise transcription limits must be enforced server-side.
- Do not rely on frontend-only restrictions for paid features.

## Final Test Pass

- `npm run typecheck -w @walkthrough/web`
- `npx vitest run src/app/actions.test.ts src/lib/meeting-intelligence-server.test.ts src/lib/local-transcription.test.ts`
- `npm run build -w @walkthrough/web`
- Confirm every tier works before public deployment: Free, Pro 50, Pro 75, Pro 100, Pro 150, Enterprise, and Developer.
- Sign in as Developer and confirm paid features are available.
- Sign in as Free and confirm paid features are blocked or limited correctly.
- Complete Stripe test checkout for each Pro tier.
- Complete Stripe test checkout for Enterprise with 3+ seats.
- Trigger Stripe webhooks locally with Stripe CLI.
- Verify production webhook after deployment.
- Upload floor plan, create walkthrough, record audio, transcribe, and review meeting intelligence.

## Known Things Not To Forget

- The local Stripe webhook secret is not the production webhook secret.
- Test Stripe price IDs are not live price IDs.
- Supabase service role key must never be exposed to the browser.
- Cloud AI costs money to the owner, even if the user pays a flat monthly price.
- Cloud AI must fail closed: keys alone are not enough; `WALKTHROUGH_CLOUD_AI_ENABLED=true` is required.
- Cloud transcription limits are included-use limits, not per-minute user billing.
- Enterprise seat emails/invites are a separate team-workspace feature from Stripe seat quantity.
- Mobile/native offline pack install still needs real device validation before final launch.
