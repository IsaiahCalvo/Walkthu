# Free self-hosted Expo Go phone experiment

The preferred experiment route uses the already authenticated Vercel connector. On October 15, 2026, its authenticated user reported billing plan `hobby`; the default account is `team_uLSMMTmD4LhtDBm9qJ8DV59v`. A separate static project `walkthu-phone-lab` was created, ID `prj_DCBe23PEJ715PUmqNo5AOFhEcMGk`. No plan upgrade, paid native build, Expo token, customer upload or environment restart is required. Stay within free limits; do not authorize charges.

Run `npm run phone:prepare-static` from this isolated experiment to export plain JavaScript and prepare `phone-site`. Review/test/commit the source before deployment. The generated output contains only the compiled sensor experiment, manifest, launch page and QR. It contains no customer plans, credentials or recordings. Deploy these files via the authenticated Vercel connector to that dedicated project, target production. Set the generated `phone-site/vercel.json` as the deployment root configuration so its HTTP headers apply. Do not deploy the parent Walkthu application or alter Survey.

Stable experience URL: `exps://walkthu-phone-lab.vercel.app/manifest.json`. The website is `https://walkthu-phone-lab.vercel.app`. Verify the assigned domain after deployment. The preparation script accepts a different verified HTTPS origin when necessary.

Current hosting status: v0.5.0 READY, deployment `dpl_DVMiWSb4iJGyJwKvqmV5JRwWzxG3`; stable alias and byte-identical QR confirmed. This version moves optional camera geometry into a guarded local WebView realm. Current plus retained0.4/0.3 launch assets, manifest/protocol/no-store headers, landing and QR pass exact HTTP/hash checks. See [publication evidence](../../docs/research/phone-worker-release050/README.md). Physical Go camera/worker operation and tracking accuracy remain unqualified. Initial hosting evidence remains in VALIDATION.md.

Before handing over the QR, remotely check the manifest returns HTTP 200, `expo-protocol-version: 0`, JSON, a UUID, runtime `exposdk:57.0.0`, and a reachable launch asset whose SHA-256 matches the exported file. Verify the landing page and QR are public without a Vercel sign-in. These checks establish hosting correctness, not a successful physical iPhone launch.

The manifest URL and scope stay fixed across compatible updates. Regenerate the UUID/date and deploy new content-addressed bundles. Reopen/reload the same experience to fetch changes; static hosting does not force a live reload during an active recording. Expo Go SDK changes can require migrating the experiment; never promise every future native capability is OTA-compatible. BLE is still absent from Expo Go.

Before replacing the static site, retain the currently published compatible
launch bundle in the new `phone-site/bundles/` directory. Fetch the existing
manifest from this same verified HTTPS origin, require its runtime/scope to match,
bound the download, and verify the bundle's SHA-256 equals its content-addressed
key before copying it. This keeps an already-fetched older manifest usable during
the update. Do this **after** preparation clears/recreates the generated directory.
Verify the existing QR PNG remains byte-identical, and upload only the closed
static file list (no recordings, source workspace, credentials or customer files).
The current optional camera release uses manifest version 0.5.0 with the same runtime,
scope, experience URL and QR; physical camera support remains unqualified.
Preparation prepends the camera module's MIT and the pinned frontend's required
notices as JavaScript comments. Record both the raw export hash and the served
bundle hash; verify their suffix equality and JS syntax rather than expecting
those two hashes to match each other.

The owner successfully opened the initial build and supplied an 80-second real iPhone recording. Version0.2 adds playback/turn controls, automatic permission-gated location, honest rates/values and private one-tap sending. See [backend/README.md](./backend/README.md) for future-agent retrieval through the existing Supabase connector. Never ask the owner to attach JSON as the default path now.

## Why this works and important constraints

Verified against Expo `sdk-57` commit `396da4641605bb19c1e6b3efff1cafaab8890a29`:

- [Expo Go loader](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/apps/expo-go/ios/Exponent/Kernel/AppLoader/EXAppLoaderExpoUpdates.m) allows unsigned manifests and converts `exps` to HTTPS. Dev-server login matching is conditional on developer metadata; this is a genuine exported app, with no developer metadata.
- The same loader rejects self-hosted Hermes bytecode. Export with `--no-bytecode`; do not upload the `.hbc` from the earlier EAS export.
- [Update.swift](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-updates/ios/EXUpdates/Update/Update.swift) requires the `expo-protocol-version` response header. Ordinary GitHub Pages JSON lacks it. Vercel static headers supply it without a server function.
- [FileDownloader.swift](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-updates/ios/EXUpdates/AppLoader/FileDownloader.swift) accepts a JSON manifest response.

Expo's standard anonymous tunnel was actually attempted here and timed out. Public Expo Snack source supports anonymous saving, but its checked SDK table did not include SDK57 and anonymous saved versions are not a verified mutable permanent update address. Neither is the current delivery dependency.
