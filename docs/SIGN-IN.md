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
