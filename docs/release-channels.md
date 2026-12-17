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

Since 2026-12-07 Nightly runs on Cloudflare Pages at
https://walkthru-nightly.kalvoe.com, for $0. It is not a second project: the
stable `walkthru` Pages project builds the `nightly` branch as a preview
(Settings > Build > Branch control: preview builds for `nightly` only), and
that branch alias is the Nightly address. The project's **Preview** variables
are the Nightly settings: the stable ones plus

- `NEXT_PUBLIC_RELEASE_CHANNEL=nightly`
- `NEXT_PUBLIC_APP_URL=https://walkthru-nightly.kalvoe.com`
- `WALKTHROUGH_STABLE_URL=https://walkthru.tools` (for the gate's button)
- `WALKTHROUGH_OPENAI_TIMING_MODEL=on`
- `WALKTHROUGH_NIGHTLY_TESTER_EMAILS=` the testers' emails, comma separated

`.github/workflows/nightly-branch.yml` moves `nightly` to each new `master`
commit, so Nightly stays the same build as stable with the beta flags on.
Each move is one Cloudflare build out of the free plan's 500 a month;
Cloudflare skips a queued build when a newer one for the branch is waiting.

The old Vercel project `walkthu-nightly` is kept but no longer builds (its
Ignored Build Step always skips). Its walkthu-nightly.vercel.app address
keeps the last Vercel build.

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

### The plan page on Survey's engine (Nightly `phone-plan-engine`)

With `phone-plan-engine` on, the plan screen is the web page
`apps/web/phone-plan.html` running in a WebView from the phone's own files
(KAL-953 step 2). The page is built and zipped into the app by
`npm run pack:phone-plan -w @walkthrough/mobile`.

- `npm start` packs it first (`prestart`), and goes on without it if it
  can't (the phone then shows its own plan screen).
- An EAS build packs it after install (`eas-build-post-install`) for the
  `nightly` profile only, and **fails** there if it can't, so a Nightly
  build never ships without the page by accident. Other profiles skip it:
  the flag is off there, and the app is smaller without the page.
- An over-the-air update carries the page only if it was packed on the
  publishing machine first. Before every Nightly `eas update`, run:

```sh
npm run pack:phone-plan -w @walkthrough/mobile
cd apps/mobile && npx eas-cli update --channel nightly ...
```

The zip is never committed. Without it, or when the page speaks another
bridge version, the phone shows its own plan screen.

Recording after the phone locks or the app goes to the background relies on the
installed app's background audio mode; in Expo Go it may stop. Keep the screen
on during a walk in Expo Go until that is tested on a real phone.
