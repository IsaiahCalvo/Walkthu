# Phase 01 / Plan 03 — User Setup Required

**Status:** App-side file edits are committed. The remaining work is environmental: install commands, an interactive prebuild prompt, and the iOS deploy decision (Mac vs EAS). Claude paused here because these steps either need real install/prebuild execution on your machine or require a human decision.

---

## What Claude already did

- ✅ `apps/mobile/app.json` — added `@config-plugins/react-native-blob-util` and `@config-plugins/react-native-pdf` to `plugins[]` in the correct order, set `enableBackgroundRecording: true` on `expo-audio`. Verified by Plan 03's verify command (`OK`).
- ✅ `apps/mobile/package.json` — declared the six new deps at Expo-SDK-55-compatible version ranges.
- ✅ `.gitignore` — added `apps/mobile/ios/` and `apps/mobile/android/` so Expo's regenerated native folders never get committed.

These are committed; you can `git log --oneline` to see them. Nothing destructive.

---

## What you need to do

### Step 1 — install the deps for real

Run this from the repo root (it'll run `npm install` under the hood and update the workspace `package-lock.json`):

```bash
cd apps/mobile
npx expo install \
  react-native-pdf \
  react-native-blob-util \
  @config-plugins/react-native-pdf \
  @config-plugins/react-native-blob-util \
  react-native-gesture-handler \
  react-native-reanimated
```

**Why `expo install` and not plain `npm install`?** Expo enforces version compatibility against the installed Expo SDK 55. `expo install` may bump the version pins Claude wrote in `package.json` to whatever Expo decides is correct — that's expected. **Accept Expo's pins; do not manually downgrade.**

Then commit the resulting changes (mostly `package-lock.json`, possibly `package.json` version bumps):

```bash
cd ../..
git add apps/mobile/package.json package-lock.json
git commit -m "chore(mobile): pin via expo install (01-03 Task 2)"
```

If `expo install` selects a **higher** version than Claude wrote, accept it.
If it selects a **lower** version, stop and ping Claude — that signals an SDK regression worth understanding before proceeding.

---

### Step 2 — decide the iOS build path (REQUIRED before Wave 3 can run)

Both spikes (`01-05` gesture overlay, `01-06` tus resumable) need a dev client installed on your iPhone 17 Pro Max. There are two ways to get one:

**Option A — borrow a Mac**
- Run `npx expo run:ios` on the Mac (USB-tether the iPhone first).
- Pros: zero extra tooling, fastest iteration, free.
- Cons: needs physical Mac access for the spike duration.

**Option B — Expo Application Services (EAS Build)**
- One-time setup at https://expo.dev (~1 hour first time): create account, link Apple ID, run `npx eas-cli@latest login`, write an `eas.json`, then `eas build --profile development --platform ios`.
- Pros: works from Windows, no Mac needed.
- Cons: ~1 hr setup, each build is a 10-20 min cloud queue.

**What to tell Claude:** reply with `ios-mac` or `ios-eas`. Claude will write `.planning/phases/01-foundations-spikes/01-03-DECISIONS.md` capturing the answer, then either:
- (mac) leave Plans 06/07 alone, OR
- (eas) add an `eas.json` task to those plans.

This decision does NOT block Step 3 (prebuild itself runs on Windows) — but it must be answered before Wave 3 spikes can deploy.

---

### Step 3 — run the prebuild

After Step 1 completes and from `apps/mobile/`:

```bash
cd apps/mobile
npx expo prebuild --clean
```

Expect a prompt: `Are you sure you want to continue? This will overwrite the contents of ios and android (Y/n)`. Answer **Y** — that's the documented intent of `--clean`. The command takes ~1-3 min on Windows.

**On Windows the iOS Pod install is skipped** — that's correct and expected. `pod install` only runs on macOS and is what `npx expo run:ios` invokes during the actual deploy. The folder structure and `Podfile` still get generated, which is what Phase 1 verifies.

Verify after it finishes:

```bash
cd apps/mobile
test -d ios && echo "✓ ios/ exists"
grep -q "react-native-pdf" ios/Podfile && echo "✓ Podfile references react-native-pdf"
grep -q "react-native-blob-util" ios/Podfile && echo "✓ Podfile references react-native-blob-util"
grep -q "UIBackgroundModes" ios/*/Info.plist && echo "✓ Info.plist has UIBackgroundModes"
```

If all four checks print ✓, Plan 03 is done. Tell Claude and it'll close out the SUMMARY with the actual versions Expo selected.

---

## If something goes wrong

- **`expo install` errors out (network / 404 / EACCES):** capture the full stderr, ping Claude, do NOT silently retry with downgrades.
- **Prebuild errors on Windows:** likely a Windows-path issue or a stale `node_modules`. Try `rm -rf node_modules && npm install` from the repo root, then retry `expo install` then `expo prebuild --clean`.
- **`react-native-pdf` Pod install fails on Mac:** `newArchEnabled: true` is REQUIRED — confirm it's still in `app.json`. Don't disable it as a "fix"; that breaks react-native-pdf@7.x outright.

---

*Generated: 2026-04-25 by Plan 01-03.*
