# Sign-in

One Kal Voe account works in Survey, Walkthru and Plot. There is one user
table, one database and one sign-in page (KAL-1057).

## Where a person signs in

In a browser on `walkthru.kalvoe.com` or `walkthru-nightly.kalvoe.com`, every
"Sign in", "Create account", "Forgot password" and "Change password" opens
**accounts.kalvoe.com**. That page lives in the Survey repo (`accounts/`,
`src/accounts/`). It sends the person back to the page they came from.

- `/auth` stays the address the app, the server and old links use. On
  kalvoe.com it only sends the person on
  (`apps/web/src/components/auth/accounts-sign-in.tsx`).
- `apps/web/src/vendor/survey-home/kalvoeAccounts.js` decides which windows go
  there and builds the address. Survey holds the source. Never edit the copy.
- These keep Walkthru's own form: the desktop app, the phone app, Teams, a
  browser with no connection, and any address off kalvoe.com (localhost,
  previews).

## The shared sign-in

The sign-in is kept in the cookie `kv_sb_auth.*` on `.kalvoe.com`, so all
three apps and their Nightlies read the same one. Signing out in one app signs
out in all of them, in that browser. An address off kalvoe.com can't read that
cookie and has a sign-in of its own.

Google, Microsoft and email with the same confirmed address land on one
account: Supabase joins them.

## Two-step sign-in and passkeys

An account can ask for a code from an authenticator app after its password
(KAL-1086). Until the code is in, the sign-in opens nothing: the database, the
files and the functions refuse it, and Walkthru reads it as signed out.

- `apps/web/src/lib/supabase/second-step.ts` is where every Supabase client,
  in the browser, on the server and in the phone app, says "nobody" for one.
  The server asks the sign-in server, because the cookie is only what the
  browser sent.
- On kalvoe.com the accounts page asks for the code. Walkthru's own form
  (`second-step-card.tsx`) and the phone's (`AuthScreen.tsx`) ask for it
  themselves, and take the one recovery code for a lost phone.
- Setting it up, passkeys and a new password with it on happen only at
  accounts.kalvoe.com/security and /password.
- A passkey belongs to kalvoe.com. The desktop and phone apps open
  accounts.kalvoe.com/passkey and get the sign-in back, locked with a one-time
  key (`passkey-sign-in.ts`). The button shows once the sign-in server takes
  passkeys.

## The check that a person is here

The sign-in server can ask for Cloudflare's check (KAL-1086). Nobody sees
anything until it asks, by refusing a call with `captcha_failed`. Then
`apps/web/src/vendor/survey-home/humanCheck.js` runs the check on
accounts.kalvoe.com/check, in a frame, and the same call goes again with its
pass. The box shows only if Cloudflare wants a press.

- Asked for by: password sign-in, a new account, a reset link, a new
  confirmation email, company sign-in, a guest link, and the current password
  in Settings. Google, Microsoft, Apple and a passkey don't need it here.
- A sign-in action runs on our server, which can't show the check. It hands the
  question back (`lib/human-check.ts`) and the page sends the form again.
- The phone app opens the same page in a web view
  (`apps/mobile/src/features/auth/HumanCheck.tsx`).
- The page is Survey's (`public/human-check.js`). The site's `frame-src` must
  list accounts.kalvoe.com.

## Links in emails

New emails open accounts.kalvoe.com. Older links still work:
`/auth/callback?code=…&next=…` (`apps/web/src/app/auth/callback/route.ts`)
swaps the one-time code for a sign-in and goes on to `next`, which must be a
page of this site. `/auth/update-password` still takes an old reset link.

## Settings

The database, its sign-in settings and the list of addresses it may send
people back to are Survey's: `scripts/supabase-auth-settings.mjs` in the Survey
repo, applied by its "Supabase auth settings" workflow. A new address goes in
that list first. Emails go out through the suite's own mail sender, set there
too.
