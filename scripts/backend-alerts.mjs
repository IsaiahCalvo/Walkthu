#!/usr/bin/env node
// scripts/backend-alerts.mjs — hourly backend check for Walkthru
// (.github/workflows/backend-alerts.yml), ported from Survey's script of the
// same name. Reads production's Supabase logs and database through the
// Supabase Management API and writes a Markdown list of problems, or nothing:
//   - failed sign-ins (password / refresh token refused) in the last hour
//   - server errors recorded in client_errors (kind 'server') in the last hour
//   - crash spikes from client_errors (web, phone, server): a crash not seen
//     in the 7 days before that happened 10+ times in the last hour, or any
//     crash 100+ times in the last hour
//   - plan quotas at 80%: database size, stored files, file downloads
//     (estimated), monthly active users (QUOTAS below, Supabase Free plan)
// Prints counts and crash messages only. Crash messages were scrubbed before
// they were stored (packages/shared/src/crash-report.ts).
//
//   SUPABASE_ACCESS_TOKEN=… SUPABASE_PROJECT_ID=… node scripts/backend-alerts.mjs [--out problems.md]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const THRESHOLDS = Object.freeze({
  failedSignInsPerHour: 30,
  serverErrorsPerHour: 5,
  newCrashPerHour: 10,
  anyCrashPerHour: 100,
});

export const QUERIES = Object.freeze({
  failedSignIns: `select count() as n from logs where source = 'edge_logs'
    and log_attributes['request.method'] = 'POST'
    and log_attributes['request.path'] like '/auth/v1/token%'
    and toInt32OrZero(log_attributes['response.status_code']) in (400, 401, 422, 429)`,
  // Downloads of stored files: bytes of each range read, plus whole reads
  // per object (sized from the database afterwards).
  storageReads: `select obj, countIf(status = '200' or (status = '206' and r2 = '')) as full_reads,
      sumIf(toInt64OrZero(r2) - toInt64OrZero(r1) + 1, status = '206' and r2 != '') as range_bytes
    from (select extract(log_attributes['request.path'], '^/storage/v1/object/(?:sign/|authenticated/|public/)?(walkthrough-assets/.+)$') as obj,
        log_attributes['response.status_code'] as status,
        splitByChar('-', replaceOne(log_attributes['request.headers.range'], 'bytes=', ''))[1] as r1,
        splitByChar('-', replaceOne(log_attributes['request.headers.range'], 'bytes=', ''))[2] as r2
      from logs where source = 'edge_logs' and log_attributes['request.method'] = 'GET'
        and log_attributes['request.path'] like '/storage/v1/object/%')
    where obj != '' group by obj`,
});

export const SERVER_ERRORS_SQL = `select coalesce(sum(repeats), 0)::int as n
  from public.client_errors
  where kind = 'server' and received_at > now() - interval '1 hour'`;

// Crash groups from the last hour, with whether the same kind + message
// showed up in the 7 days before it.
export const CRASH_SPIKE_SQL = `with recent as (
    select kind, left(message, 160) as message, sum(repeats)::int as times,
      string_agg(distinct coalesce(platform, '?'), ', ') as platforms,
      max(build) as build
    from public.client_errors where received_at > now() - interval '1 hour'
    group by 1, 2
    having sum(repeats) >= ${THRESHOLDS.newCrashPerHour}),
  marked as (
    select r.*, exists (
        select 1 from public.client_errors o
        where o.kind = r.kind and left(o.message, 160) = r.message
          and o.received_at <= now() - interval '1 hour'
          and o.received_at > now() - interval '7 days') as seen_before
    from recent r)
  select * from marked
  where not seen_before or times >= ${THRESHOLDS.anyCrashPerHour}
  order by times desc limit 20`;

// Supabase Free plan limits (supabase.com/pricing, checked 2026-11-12).
// Walkthru's project is on Free; past these the project is restricted until
// it moves to a paid plan, so the alert gives time to decide.
export const QUOTA_ALERT_AT = 0.8;
const MB = 1024 ** 2;
const GB = 1024 ** 3;
export const QUOTAS = Object.freeze({
  databaseBytes: { label: "Database size", limit: 500 * MB, bytes: true, over: "Free plan limit; Pro includes 8 GB" },
  storageBytes: { label: "Stored files (Supabase)", limit: 1 * GB, bytes: true, over: "Free plan limit; Pro includes 100 GB" },
  egressBytesPerMonth: { label: "File downloads (egress, estimated from the last 24 hours)", limit: 5 * GB, bytes: true, over: "Free plan limit; Pro includes 250 GB" },
  monthlyActiveUsers: { label: "Monthly active users", limit: 50_000, over: "Free plan limit; Pro includes 100,000" },
});

const formatAmount = (value, quota) =>
  quota.bytes
    ? value >= GB
      ? `${(value / GB).toFixed(2)} GB`
      : `${Math.round(value / MB)} MB`
    : Math.round(value).toLocaleString("en-US");

/** One line per quota at or past QUOTA_ALERT_AT of its limit. */
export function quotaProblemsFrom(usage, quotas = QUOTAS) {
  const problems = [];
  for (const [key, quota] of Object.entries(quotas)) {
    const value = Number(usage[key]);
    if (!Number.isFinite(value) || value < quota.limit * QUOTA_ALERT_AT) continue;
    const share = Math.round((value / quota.limit) * 100);
    problems.push(`- ${quota.label}: ${formatAmount(value, quota)} of ${formatAmount(quota.limit, quota)} (${share}%). ${quota.over}.`);
  }
  return problems;
}

export const QUOTA_SQL = `select pg_database_size(current_database()) as database_bytes,
  (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects) as storage_bytes,
  (select count(*) from auth.users u where u.last_sign_in_at >= date_trunc('month', now())
     or exists (select 1 from auth.sessions s where s.user_id = u.id
       and coalesce(s.refreshed_at, s.updated_at, s.created_at) >= date_trunc('month', now()))) as monthly_active_users`;

const sqlText = (value) => `'${String(value).replace(/'/g, "''")}'`;

/** Sizes of the objects read, so whole reads can be counted in bytes. */
export function objectSizesSql(objects) {
  const pairs = objects.map((obj) => {
    const slash = obj.indexOf("/");
    return `(${sqlText(obj.slice(0, slash))}, ${sqlText(obj.slice(slash + 1))})`;
  });
  return `select o.bucket_id || '/' || o.name as obj, (o.metadata->>'size')::bigint as size
    from storage.objects o join (values ${pairs.join(", ")}) as v(bucket_id, name)
      on o.bucket_id = v.bucket_id and o.name = v.name`;
}

/** Quota usage from the raw query answers; per-day counts become a month. */
export function quotaUsageFrom({ database, storageReads = [], sizes = [] }) {
  const sizeOf = new Map(sizes.map((row) => [row.obj, Number(row.size) || 0]));
  const egress24h = storageReads.reduce(
    (sum, row) =>
      sum + Number(row.range_bytes || 0) + Number(row.full_reads || 0) * (sizeOf.get(row.obj) || 0),
    0,
  );
  return {
    databaseBytes: Number(database?.database_bytes || 0),
    storageBytes: Number(database?.storage_bytes || 0),
    monthlyActiveUsers: Number(database?.monthly_active_users || 0),
    egressBytesPerMonth: egress24h * 30,
  };
}

/** Problems as Markdown bullet lines, given the counts the queries returned. */
export function problemsFrom({ failedSignIns, serverErrors, crashGroups = [] }, limits = THRESHOLDS) {
  const problems = [];
  if (failedSignIns >= limits.failedSignInsPerHour) {
    problems.push(`- ${failedSignIns} failed sign-ins in the last hour (alert at ${limits.failedSignInsPerHour}). Someone may be guessing passwords.`);
  }
  if (serverErrors >= limits.serverErrorsPerHour) {
    problems.push(`- ${serverErrors} server errors in the last hour (alert at ${limits.serverErrorsPerHour}). See the crash list below or the daily summary.`);
  }
  for (const group of crashGroups) {
    const isNew = !group.seen_before && group.times >= limits.newCrashPerHour;
    if (!isNew && group.times < limits.anyCrashPerHour) continue;
    const what = String(group.message || "").replace(/[\r\n|`]+/g, " ").slice(0, 160);
    problems.push(`- ${isNew ? "New crash" : "Crash spike"}: ${group.times} times in the last hour (${group.kind}; ${group.platforms || "?"}; build ${group.build || "?"}): ${what}`);
  }
  return problems;
}

async function queryLogs(sql, hours) {
  const end = new Date();
  const start = new Date(end.getTime() - hours * 3600_000);
  const url = new URL(`https://api.supabase.com/v1/projects/${process.env.SUPABASE_PROJECT_ID}/analytics/endpoints/logs`);
  url.searchParams.set("sql", sql);
  url.searchParams.set("iso_timestamp_start", start.toISOString());
  url.searchParams.set("iso_timestamp_end", end.toISOString());
  const response = await fetch(url, { headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}` } });
  if (!response.ok) throw new Error(`logs query answered ${response.status}`);
  const body = await response.json();
  if (body.error) throw new Error(`logs query failed: ${JSON.stringify(body.error).slice(0, 200)}`);
  return body.result || [];
}

async function queryDatabase(sql) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${process.env.SUPABASE_PROJECT_ID}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  if (!response.ok) throw new Error(`database query answered ${response.status}`);
  return response.json();
}

async function readQuotaUsage() {
  const [[database], storageReads] = await Promise.all([
    queryDatabase(QUOTA_SQL),
    queryLogs(QUERIES.storageReads, 24),
  ]);
  const wholeReads = storageReads.filter((row) => Number(row.full_reads) > 0).map((row) => String(row.obj));
  const sizes = [];
  for (let i = 0; i < wholeReads.length; i += 200) {
    sizes.push(...(await queryDatabase(objectSizesSql(wholeReads.slice(i, i + 200)))));
  }
  return quotaUsageFrom({ database, storageReads, sizes });
}

async function main() {
  if (!process.env.SUPABASE_ACCESS_TOKEN || !process.env.SUPABASE_PROJECT_ID) {
    throw new Error("SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_ID are required");
  }
  const out = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null;
  const [signIns, serverErrors, crashes, quotas] = await Promise.all([
    queryLogs(QUERIES.failedSignIns, 1),
    // Until migration 20261112201000 is live there is no client_errors table.
    queryDatabase(SERVER_ERRORS_SQL).catch(() => [{ n: 0 }]),
    queryDatabase(CRASH_SPIKE_SQL).catch(() => []),
    readQuotaUsage(),
  ]);
  const counts = {
    failedSignIns: Number(signIns[0]?.n || 0),
    serverErrors: Number(serverErrors[0]?.n || 0),
    crashGroups: (Array.isArray(crashes) ? crashes : []).map((row) => ({ ...row, times: Number(row.times) })),
  };
  console.log(`failed sign-ins/hour ${counts.failedSignIns}, server errors/hour ${counts.serverErrors}, crash groups over threshold ${counts.crashGroups.length}`);
  console.log(`quotas: ${Object.entries(quotas).map(([key, value]) => `${key} ${Math.round((value / QUOTAS[key].limit) * 100)}%`).join(", ")}`);
  const problems = [...problemsFrom(counts), ...quotaProblemsFrom(quotas)];
  if (out) fs.writeFileSync(out, problems.length ? `${problems.join("\n")}\n` : "");
  if (problems.length) console.log(problems.join("\n"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[backend-alerts] ${error.message}`);
    process.exitCode = 1;
  });
}
