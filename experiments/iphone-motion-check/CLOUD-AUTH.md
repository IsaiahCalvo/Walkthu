# Persistent Expo authorization in Codex Cloud

**Optional EAS route.** For the no-Expo-login experiment, read [STATIC-PHONE.md](./STATIC-PHONE.md) first. The existing Vercel connection can publish an exported app without changing this cloud environment or provisioning an Expo token.

The user wants all builds/publication to stay in the cloud, with one permanent phone QR and later compatible updates fetched on reopen. Do not send the user source-install commands or ask for a password/token in chat. No paid plan, positioning service, build purchase or overage is authorized.

## One-time account configuration

1. In Expo account **isaiahcalvo**, create a personal access token named `Codex Walkthu publisher`: <https://expo.dev/settings/access-tokens>.
2. In the managed cloud environment settings for this repository, add it as a **secret** bound to the environment variable **EXPO_TOKEN**. Save the configuration and refresh/recreate the environment so the binding takes effect. Do not put it in chat, source control, an `EXPO_PUBLIC_*` variable, app config, a public environment variable or build output. The publisher already accepts this variable directly. The environment-status tool can check binding readiness without revealing its value.

The current desktop-managed cloud environment reports secret variable/file bindings separately from runtime variables. Its checked configuration has **no secrets configured**. Do not assume this managed environment has the same secret lifecycle as the Codex web setup workflow below. Prefer its supported runtime secret binding when available; no credential file or setup snippet is then required.

### Fallback for setup-only secrets

If using a Codex cloud environment whose secrets are available only during setup, store **EXPO_TOKEN** under **Secrets** and add the following to that environment's **setup script**. This deliberately provisions a private credential for the authorized publisher. It does not put the token in the app:

```bash
set +x
if [ -n "${EXPO_TOKEN:-}" ]; then
  install -d -m 700 "$HOME/.config/walkthu"
  expo_credential_tmp=$(mktemp "$HOME/.config/walkthu/expo-token.XXXXXX")
  chmod 600 "$expo_credential_tmp"
  printf '%s' "$EXPO_TOKEN" > "$expo_credential_tmp"
  mv -f "$expo_credential_tmp" "$HOME/.config/walkthu/expo-token"
  unset expo_credential_tmp
fi
```

Then restart/recreate the cloud environment so setup receives the secret. Merely adding a secret to an already running container does not establish that it was injected.

This fallback applies to the [documented setup-only secret lifecycle](https://developers.openai.com/codex/cloud/environments), which removes secrets before the agent phase. Setup exports do not persist either. The publisher reads the private file only when publishing and supplies it to its child EAS process; it does not log it or expose it to Metro/application code. The runtime task is intentionally being granted access to publish to Expo. Keep this environment limited to trusted repository work. The file is not a stronger boundary against other code running as the same container user.

Environment secrets/settings persist across fresh containers; the setup script recreates the private file each time. This avoids relying on a cached interactive Expo login, a Mac or human chat memory. Revoke/replace the token in Expo and update the environment secret if access should end. Refreshing the environment installs the replacement.

## Future-agent instructions

- Read this file before phone publishing. Check authorization by running the publisher; never print the token or dump process environments/credential files.
- `publish-phone-update.mjs` accepts the private credential or an explicitly provisioned `EXPO_TOKEN`, verifies the expected owner and refuses Survey's project ID.
- Use the dedicated lab project and stable `phone-lab` branch. Compile/check source and publish compatible changes there; return the actual generated QR only after successful publication.
- Existing Expo Go native modules can receive new JavaScript. An absent native capability such as BLE needs a separate compatible build; changing JavaScript cannot add it.
- Verify free-plan allowance before publication. Do not upgrade billing, buy a service or create a paid EAS build.
- The cloud's present GitHub integration cannot list/manage Actions secrets (403). A CI-only alternative would require extra GitHub permissions; it is not the chosen route here.

## Verified status

At preparation time, Expo/EAS in this cloud workspace both reported **Not logged in**; `EXPO_TOKEN` was absent. No real token was created, copied, read or stored, and no remote project/update was created. The private-file path and setup snippet are a prepared authentication route, not a claim that authentication has occurred.
