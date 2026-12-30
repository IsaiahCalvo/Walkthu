# Walkthru Nightly Cron Worker (`workers/cron`)

> **Not deployed, and not needed.** Live, two scheduled jobs in the shared database (`pg_cron`:
> `walkthru-audio-cleanup` and `walkthru-crash-summary`) call the same two routes at the same times
> (checked 2026-12-30). Run one or the other, never both.

Cloudflare Worker that triggers Walkthru's two nightly internal routes on `walkthru.kalvoe.com`:

| Cron (UTC) | Route | Repeats |
| --- | --- | --- |
| `0 3 * * *` | `GET /api/internal/audio-cleanup` | Up to 30 passes while backlog or floor/preview cleanup still claims work |
| `15 7 * * *` | `GET /api/internal/crash-summary` | Once |

## Environment variables

### On this Cloudflare Worker (`workers/cron`)

- `CRON_SECRET` (secret, required) — sent as `Authorization: Bearer <CRON_SECRET>` to the Pages routes.
- `TARGET_ORIGIN` (var, required) — HTTPS origin of the Walkthru Pages site (e.g. `https://walkthru.kalvoe.com`).

### On the Walkthru Cloudflare Pages site (`walkthru.kalvoe.com`)

- `CRON_SECRET` (secret, required) — must match the Worker's `CRON_SECRET`.
- `CLEANUP_PROFILE` (optional) — set `small` on Cloudflare Pages free plan so each `/api/internal/audio-cleanup` pass stays under the 50-subrequest cap.
- **Brevo crash-summary email** (read by `apps/web/src/lib/crash-summary.ts` `sendOwnerEmail`, sent to `https://api.brevo.com/v3/smtp/email`):
  - `BREVO_API_KEY` (secret, required to send) — Brevo transactional API key (sent in the `api-key` header).
  - `ALERT_EMAIL_TO` (var/secret, required to send) — recipient address for the 24-hour crash digest.
  - `ALERT_EMAIL_FROM` (optional) — sender address; accepts `"alerts@walkthru.tools"` or `"Walkthru Alerts <alerts@walkthru.tools>"`. Must be a verified sender in Brevo.
  - `INVITE_EMAIL_FROM` (optional fallback) — used as the sender if `ALERT_EMAIL_FROM` is not set.
  - If `BREVO_API_KEY`, `ALERT_EMAIL_TO`, or both `ALERT_EMAIL_FROM` and `INVITE_EMAIL_FROM` are missing, `/api/internal/crash-summary` still returns HTTP `200` with `{ sent: false, reason: "BREVO_API_KEY, ALERT_EMAIL_TO or a from address is missing." }`.
