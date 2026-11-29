# Walkthu #406: [Tester] Walkthru: Sign in can hang for minutes with no timeout or error

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/406
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a saved walk (here: Pass53 Walk Edit).
2. If the walk stays on “Loading floor plan…”, reload.
3. If you are sent to the Welcome back sign-in page, enter the account email and password and click Sign in once.
4. Watch the Sign in button and whether any error appears. Do not click Sign in again.

## What went wrong

Pass 101 was blocked from about 4:30 AM ET Nov 26. The walk stayed on “Loading floor plan…” for more than 60 s. After Stop and reload, the app briefly showed “Couldn’t load walkthrough / The request failed. Try it again.” The next document request took about 1.3 minutes and then redirected to the sign-in page, so the session was gone. No console errors.

On the Welcome back page, one Sign in click did not complete and showed no error. The button looked pending for about 30 s, then went back to normal, and the page stayed on /auth. In the network log, the sign-in request was still Pending after more than 2.5 minutes. Other same-origin fetches on that page took 40 s to 1.9 minutes, and some stayed Pending. A plain GET of the site root and of /auth still returned 200 in about half a second during this, so the hang was in signed-in and sign-in requests, not the public HTML.

This is the product issue: when the backend cannot answer, Sign in can hang for minutes with no timeout or error, and a slow reload can drop the session without explaining why.

Background (read-only check, same morning): this was not a Vercel or public Supabase status-page outage (both said All Systems Operational). The Walkthru Nightly deploy was unchanged and Ready (`e57044c`). There was no Vercel firewall attack, and this plan does not keep runtime function logs. The shared Survey Supabase project, which Walkthru uses for accounts, was in a backend failure: health advisors at 4:41 AM ET reported 100% Auth 5xx (36 requests) and 100% Data API 5xx (56 requests) across two five-minute windows. Edge logs from 4:25–4:42 AM ET showed 182 responses at 504 and 32 other 5xx, versus 25 at 200, including 504s on Auth token refresh and /user. PostgREST logged “Thread killed by timeout manager” from about 4:22 AM ET. Auth 504s were still appearing at 4:41 AM ET. Public /auth HTML was fast again by 4:40 AM ET; sign-in itself was not retried.

Found in Pass 101. Screenshots described, not uploaded (address bar and the sign-in form were visible). No passwords or tokens.

## What it should do

If sign-in cannot complete, the app times out in a reasonable time and shows an error. A failed load should not silently sign the account out without a message.

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.

## Recapture review

The original sign-in-form screenshot with a filled password was not uploaded. These Pass 101 shots are clean: the Welcome-back form with an empty password, the “Couldn’t load walkthrough” error, and the walk stuck on “Loading floor plan…”.
