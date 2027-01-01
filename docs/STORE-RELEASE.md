# Walkthru in the app stores

How Walkthru's phone app (`apps/mobile`, Expo) gets into the App Store and
Google Play. App id on both: `com.kalvoe.walkthrough`. It can never change after
the first upload. Survey has the same page for its app; accounts, costs and the
D-U-N-S number are the same for both and are written there once
(Survey `docs/STORE-RELEASE.md`, section 1).

## 1. Build

Actions > **Store build** > Run workflow, on `master`
(`.github/workflows/store-build.yml`). It makes:

- `google-play-signed-…`: the bundle (`.aab`) to upload in the Play Console.
- the iPhone archive. Tick "Send the iPhone build" and it goes to App Store
  Connect, where TestFlight and the store page pick it up. Nothing is published
  by the workflow: the last step is always a person's, in the store.

The version people see is `version` in `apps/mobile/app.json`. The build number
is the workflow's run number, so it always goes up, as both stores need.
`scripts/check-store-build.mjs` stops a build with the wrong app id, an old
system target, a permission the app never uses, or no plan page inside.

Keys go in the repo's Actions secrets, never in a file here (this repo is
public). With no keys the workflow still runs, as a check.

| Secret | What it is |
| --- | --- |
| `WALKTHRU_UPLOAD_KEYSTORE`, `WALKTHRU_UPLOAD_PASSWORD` | Google's upload key (`.jks` as base64, alias `upload`) and its password. Not made yet: make it with the Play account. |
| `APP_STORE_CONNECT_KEY`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID` | An App Store Connect API key with the Admin role. It lets the workflow make Apple's certificates by itself. |

`appleTeamId` in `apps/mobile/app.json` is a free team's. Put the paid team's id
there and in `apps/web/public/.well-known/apple-app-site-association` before the
first upload; the two must match, or links won't open the app.

Changes to the web screens reach the installed app by themselves. A new store
build is needed only when `apps/mobile/app.json`, a plugin or a native package
changes; raise `runtimeVersion` with it.

## 2. Listing

Text in the fastlane layout, for a person or an upload robot:
`fastlane/metadata/en-US/` (Apple) and `fastlane/metadata/android/en-US/`
(Google). `scripts/check-store-listing.test.mjs` holds the length limits. Rules:
only what the released app does, no prices, no plan names.

Category: Productivity on both. Pictures (icon 512, feature graphic, phone and
tablet shots) are in the project's files under `store/walkthru/`.

## 3. Answers the stores ask for

**Payments, Android.** The app sells nothing and links to nothing sold outside it.
Settings > Subscription shows the plan by name only, and limit messages have no
Upgrade (`apps/web/src/lib/purchase-ui.ts`). Google: "in-app purchases?" No.

**Payments, iPhone** (KAL-1087, owner 2026-12-31). Settings > Subscription sells
Walkthru Pro and the Suite at our own site's price: on our website first (United
States only, Apple's rule 3.1.1(a)) and with Apple second (everywhere, rule
3.1.3(b)). The two buttons must stay alike: Survey's `docs/STORE-RELEASE.md`,
section 4, has the rules, and the steps in App Store Connect. They are the same
here with these product ids:

| Product id | Price (US) |
| --- | --- |
| `com.kalvoe.walkthrough.pro.monthly` | $12 |
| `com.kalvoe.walkthrough.pro.yearly` | $120 |
| `com.kalvoe.walkthrough.suite.monthly` | $24 |
| `com.kalvoe.walkthrough.suite.yearly` | $240 |

The notice address is the same one as Survey's. The page is Survey's own
(`apps/web/src/vendor/survey-viewer/src/phonePlans`), and so is the phone's side
(`apps/mobile/modules/kalvoe-store/ios/KalvoeStore.swift`): change either in Survey
and copy it here byte for byte. Survey's `ios/StoreCheck` tests it against Apple's
App Store testing kit. Until the App Store has all four products, and in an app
built before this, the page shows the plan by name.

**Sign-in.** Google and Microsoft are offered, so Apple needs its own button too
(rule 4.8). It is in the app. It works once Sign in with Apple is turned on for
the app id and in Supabase (KAL-882).

**Account deletion.** In the app: Settings > General > Delete account, type your
email. On the web, with no app: https://walkthru.kalvoe.com/delete-account

**Reviewer's login.** Make an account on the live app with a sample walk (made-up
building, no real names) and put its email and password in the store's own form
only.

**Age rating.** No violence, gambling, sexual content, drugs or horror. People
can share walks with people they invite; there is no chat and no public posting.
No ads. Google audience: 18 and over. Expected: Everyone / 4+.

**Encryption (Apple).** Only standard HTTPS: exempt (set in `app.json`).

**Data.** Sent encrypted. Never sold, never used for ads or tracking. People can
ask for deletion. Apple's list is also in `app.json` (`privacyManifests`); keep
the two the same.

| Data | Collected | Needed | Used for |
| --- | --- | --- | --- |
| Email address, user id | Yes | Yes | Account, app features |
| Name | Yes | Optional | Account, app features |
| Photos and videos | Yes | Optional | App features |
| Voice and sound recordings | Yes | Optional | App features |
| Files, notes and marks on plans | Yes | Yes | App features |
| Crash reports (no names or file names) | Yes | Yes | Finding faults |
| Plan status | Yes | Optional | App features |
| Location, contacts, browsing, device or ad ids, card details | No | | |

A photo keeps the place and time the camera saved in it. The app itself never
asks for location.

**Google's foreground service form.** Microphone: "The person starts a recording
of their site walk and locks the phone or opens another app; the recording goes
on, with a notice that stays up until they stop it." Media playback: playing that
recording back. Google wants a short film of each.

## 4. Links that open the app

- iPhone: `apps/web/public/.well-known/apple-app-site-association` is live.
- Android: `apps/web/public/.well-known/assetlinks.json` can only be written
  once Google holds the app: copy the SHA-256 of the **app signing key** from
  Play Console > Test and release > App integrity. Copy the shape of Survey's.
- Then the store pages go in `public/phone-gate.js` and the owner says when to
  switch it on (suite rules, "No phone browser version").

## 5. First release

1. Google: Internal testing (no review), install it on a real phone, walk
   sign-in, a plan, a Node with a photo, a recording with the screen locked, no
   signal, and deleting a test account. Then Production, 20% then 100%.
2. Apple: TestFlight, the same walk, then Submit for Review.
