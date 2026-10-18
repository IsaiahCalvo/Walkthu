# Supabase access that survives workspace restarts

Walkthru: `whykqvjslxprlyztwcbp`. The connected Supabase MCP currently exposes Survey only; its OAuth scope is separate from the CLI credential.

## Recover first

```bash
npm run supabase:access -- status
npm run supabase:access -- cli projects list --output json
```

The helper verifies both project management access and a read-only `select 1` database query. It checks `SUPABASE_ACCESS_TOKEN`, `/workspace/.credentials/supabase/access-token`, then `~/.supabase/access-token`. It tries another saved credential when one is expired or lacks Walkthru access. If the CLI keyring is the only working source, it automatically recovers that credential into both protected files. Network/server errors do not trigger a login flow.

The persistent file is outside Git, mode `0600`, with a `0700` directory. Set `WALKTHRU_SUPABASE_TOKEN_FILE` to use another private file. Outside `/workspace`, the default is `~/.local/share/walkthru/supabase/access-token`.

## Save an authorized login

The previous cloud login depended on an ephemeral system keyring. Supabase documents a fallback credential file. Prefer that fallback in this cloud workspace, then immediately persist the verified credential:

```bash
umask 077
DBUS_SESSION_BUS_ADDRESS=unix:path=/workspace/.supabase-no-keyring.sock \
  npx --yes supabase@2.109.0 login --no-browser --name walkthru-codex-persistent --agent no
npm run supabase:access -- remember
```

Provide the actual URL emitted by that running process directly in chat if user authentication is required. The browser displays the verification code. Do not reuse a link from a stopped CLI process, expect an email, or make a new login request before checking saved access.

Some cloud keyring backends ignore the DBus setting. `remember` therefore reads the documented fallback file or the CLI's native keyring entry, verifies the credential and saves both protected files atomically. Subsequent commands recover it automatically and pass it to the CLI through its supported environment variable. Tokens never appear in arguments or normal output. The npm command uses Node's `--use-env-proxy` flag so HTTPS requests honor the managed environment proxy.

## Persistence boundaries

This fixes loss of the in-memory keyring across stop/start cycles that retain workspace files. Supabase can still revoke or expire a token, and deleting/replacing the workspace can remove local files. A managed environment secret named `SUPABASE_ACCESS_TOKEN` is the supported option for replacement environments; the current environment has no such binding or writable secret-management tool. Do not claim that a local backup is a managed secret.

Supabase currently creates a classic PAT through browser CLI login. Project-scoped PATs are supported through the environment or `login --token`. Never substitute an application's publishable/service-role key for a management PAT, or weaken application auth to gain platform access.

## Database commands

Direct PostgreSQL connections may be unavailable from this environment. A verified CLI credential also works with the HTTPS Management API, including targeted migration application and read-only release verification. Keep the bearer token in process memory; do not print request headers or dump credentials to shell output. Apply only the intended migrations, check recorded history, and keep local migration filenames aligned with recorded versions.

References: [CLI credential storage](https://supabase.com/docs/reference/cli/supabase-login), [personal access tokens](https://supabase.com/docs/guides/platform/access-tokens).
