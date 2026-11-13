# Sign-in

Walkthru signs people in three ways:

1. **Email and password** (Walkthru's own Supabase Auth), with a
   "Forgot password?" link that emails a reset link.
2. **Kal Voe account** (`custom:kalvoe`): one login shared by Walkthru, Plot
   and Survey. Survey's Supabase project acts as the sign-in provider (its
   OAuth 2.1 / OpenID Connect server), so Google, Microsoft, company sign-in
   and password reset all happen on Survey's login page. Walkthru keeps its own
   database and its own user rows; Supabase links a Kal Voe sign-in to an
   existing Walkthru user with the same confirmed email.
3. **Google / Microsoft directly** (`google`, `azure`): supported in code for a
   direct setup, but the plan is to reach them through the Kal Voe account.

## How the return trip works

Every flow that leaves the app comes back to `/auth/callback?code=…&next=…`
(`apps/web/src/app/auth/callback/route.ts`). The route swaps the one-time
code for a session cookie and continues to `next`, which must be a same-site
path. Password reset sets `next=/auth/update-password`.

The callback URL is built from the request's host, so Nightly and preview
deployments come back to themselves. Supabase only follows redirect URLs on
its allow list, so each deployment must be listed there.

## Switching a provider on

Buttons stay hidden until the provider is listed in the Vercel env var
`AUTH_OAUTH_PROVIDERS` (comma separated), for example:

```bash
AUTH_OAUTH_PROVIDERS=custom:kalvoe
```

Before setting it:

- Walkthru Supabase → Authentication → URL Configuration: add
  `https://<each deployment>/auth/callback` (production, Nightly,
  `http://localhost:3000/auth/callback`) to Redirect URLs.
- For `custom:kalvoe`: register Walkthru as an OAuth client in Survey's
  Supabase project (Authentication → OAuth Server → Clients), with redirect
  URI `https://whykqvjslxprlyztwcbp.supabase.co/auth/v1/callback`. Then in
  Walkthru's Supabase (Authentication → Providers → New provider → OIDC) add
  `custom:kalvoe` with issuer
  `https://cvamwtpsuvxvjdnotbeg.supabase.co/auth/v1` and that client's ID and
  secret, scopes `openid email profile`. Secrets go dashboard to dashboard,
  never through chat or git.
- Survey must treat Walkthru as a login-only app, not an AI agent: its
  consent page skips the agent screen for Kal Voe apps, and their tokens
  cannot read Survey data (Survey repo, KAL ticket for shared login).

## Email

Reset and confirmation emails come from Supabase Auth's mailer. Its built-in
sender allows only a few emails an hour, so production should use custom SMTP
(Resend, already used for invites).
