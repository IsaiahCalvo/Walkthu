# Release channels and feature flags

One codebase, one database, two copies of each app (modelled on Survey's
`docs/RELEASE-CHANNELS.md`).

| Copy | Built from | Who sees unfinished features |
| --- | --- | --- |
| **Walkthrough** (stable) | `master`, as today | Nobody. Beta flags are always off. |
| **Walkthrough Nightly** | the same `master` commit, with `NEXT_PUBLIC_RELEASE_CHANNEL=nightly` | Every beta flag is on. Only developer accounts and the emails in `WALKTHROUGH_NIGHTLY_TESTER_EMAILS` may use it. |

Nightly looks different on purpose: the tab says "Walkthrough Nightly" and a
thin violet line with a "Nightly" tag runs across the top of every screen
(`apps/web/src/components/nightly/nightly-brand.tsx`). Anyone else who signs in
sees a "for testers" screen instead of the app
(`apps/web/src/components/nightly/nightly-gate.tsx`, checked on the server in
`apps/web/src/app/layout.tsx`).

Both copies use the same production Supabase project, so there is never a
second schema to keep in step. That is why Nightly is built from `master`, not
from a long-lived side branch.

## Feature flags

`packages/shared/src/feature-flags.ts` lists every flag, each with a stage:

- `beta`: unfinished. Shows only in Nightly. Stable never shows it.
- `rollout`: ready for stable. On where its env var says `1`, on both copies.

Web code checks `isWebFeatureOn('<key>')` (`apps/web/src/lib/release-channel.ts`);
phone code checks `isMobileFeatureOn('<key>')`
(`apps/mobile/src/lib/releaseChannel.ts`). One browser can force a flag on
Nightly or a dev server with `localStorage.setItem('walkthrough.flag.<key>', '1')`
(or `'0'`). On a stable production build that cannot turn a beta flag on.

Survey also keeps a `feature_flags` table and a `/flags` admin page for
tester-only rollouts. Walkthru does not have that yet; add it when the first
flag needs a staged rollout to stable.

### Shipping unfinished work

1. Add the key to `FEATURE_FLAGS` with `stage: "beta"`.
2. Wrap the new UI in the flag check. Keep the old path working when it is off.
3. Merge to `master` as usual. Stable hides it; Nightly shows it.

### Moving a feature to stable

1. Use it on Nightly until Isaiah says it can ship.
2. Change its stage to `"rollout"` with an `env` switch, and set that env var
   on the stable Vercel project.
3. A week or so later, delete the flag and the old path.

## The Nightly web copy

Set up on 2026-11-12: Vercel project `walkthu-nightly`, served at
https://walkthu-nightly.vercel.app. The steps below are how it was made,
in case it ever needs rebuilding.

Walkthru ships every `master` push straight to production, so Nightly does not
need Survey's alias workflow. A second Vercel project does it:

1. In Vercel, add a new project from the same GitHub repo (name it
   `walkthu-nightly`, giving `walkthu-nightly.vercel.app`). Same build settings
   as the stable project (`vercel.json` covers them).
2. Copy the stable project's environment variables to it, then add:
   - `NEXT_PUBLIC_RELEASE_CHANNEL=nightly`
   - `WALKTHROUGH_NIGHTLY_TESTER_EMAILS=` the testers' emails, comma separated
   - `WALKTHROUGH_STABLE_URL=` the normal app's address (for the gate's button)
   - `NEXT_PUBLIC_APP_URL=https://walkthu-nightly.vercel.app`
3. Remove the `crons` entry's effect on the copy: Vercel runs crons only on
   the production deployment of each project, so the nightly project would run
   `audio-cleanup` too. It is safe to run twice, but you can turn crons off in
   that project's settings.
4. Add the nightly address to Supabase Auth's allowed redirect URLs.

Every `master` push then builds both copies. Vercel's free plan allows 100
deploys a day, so this doubles the count per push.

## Phones

`apps/mobile/eas.json` has a `nightly` build profile. It sets
`EXPO_PUBLIC_RELEASE_CHANNEL=nightly`; `apps/mobile/app.config.js` then names
the app "Walkthrough Nightly" and gives it its own id (`….nightly`), so it
installs beside the normal app. Set `EXPO_PUBLIC_APP_URL` for that profile to
the nightly web address. Build with `eas build --profile nightly`; it uses the
`nightly` update channel, so JavaScript updates reach testers on reopen.

### Expo Go and over-the-air updates

The phone app uses only modules Expo Go ships (Expo SDK 58), so the same
JavaScript opens in Expo Go. Since Dec 3 (store builds, PR 675) `app.json` pins
a fixed `runtimeVersion` for installed builds, and Expo Go refuses an update
with a fixed runtime. Publish an Expo Go update with the SDK's runtime instead:

```sh
cd apps/mobile
WALKTHRU_EXPO_GO=1 npx eas-cli update --channel production --platform ios --environment production
```

`app.config.js` then sets `runtimeVersion` to `exposdk:58.0.0`. Installed store
builds don't take that update; publish them one without `WALKTHRU_EXPO_GO`.
`npx expo start --go` also still works. Adding a native module Expo Go lacks,
or a config plugin that changes native code, breaks Expo Go: check Expo Go's
module list first.

Recording after the phone locks or the app goes to the background relies on the
installed app's background audio mode; in Expo Go it may stop. Keep the screen
on during a walk in Expo Go until that is tested on a real phone.
