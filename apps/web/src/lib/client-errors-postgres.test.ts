import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CRASH_SPIKE_SQL, SERVER_ERRORS_SQL } from "../../../../scripts/backend-alerts.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const clientErrorsSql = readFileSync(
  join(repoRoot, "supabase/migrations/20261112201000_client_errors.sql"),
  "utf8",
);
const profileNameSql = readFileSync(
  join(repoRoot, "supabase/migrations/20261112200000_profile_name_from_oauth.sql"),
  "utf8",
);
const profileNameSkipEmailsSql = readFileSync(
  join(repoRoot, "supabase/migrations/20261113170000_profile_name_skip_emails.sql"),
  "utf8",
);
const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

async function database() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
  `);
  return db;
}

async function as(db: PGlite, role: string) {
  await db.exec(`reset session authorization; set session authorization ${role};`);
}

describe("client_errors (crash reports)", () => {
  it("lets browsers report but never read, and clips every field", async () => {
    const db = await database();
    await db.exec(clientErrorsSql);
    await as(db, "anon");

    const ok = await db.query<{ ok: boolean }>(`
      select public.report_client_error(
        'error', repeat('m', 500), repeat('s', 2000), repeat('r', 200), null,
        'web-desktop', 'Chrome 140', now() + interval '1 day', 99999, 'rep-1'
      ) as ok`);
    expect(ok.rows[0]?.ok).toBe(true);
    // Same report id again (another tab) is stored once.
    await db.query(`select public.report_client_error('error', 'm', p_report_id => 'rep-1')`);
    const bad = await db.query<{ ok: boolean }>(
      `select public.report_client_error('nonsense', 'm') as ok`,
    );
    expect(bad.rows[0]?.ok).toBe(false);

    await expect(db.query("select * from public.client_errors")).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      db.query("insert into public.client_errors (kind, message) values ('error', 'x')"),
    ).rejects.toThrow(/permission denied/);

    await as(db, "service_role");
    const rows = await db.query<{
      message_len: number;
      stack_len: number;
      route_len: number;
      repeats: number;
      future: boolean;
    }>(`
      select length(message) message_len, length(stack) stack_len,
        length(route) route_len, repeats, occurred_at > now() future
      from public.client_errors`);
    expect(rows.rows).toEqual([
      { message_len: 300, stack_len: 1500, route_len: 120, repeats: 1000, future: false },
    ]);
  });

  it("stops taking reports during a flood", async () => {
    const db = await database();
    await db.exec(clientErrorsSql);
    await db.exec(`
      insert into public.client_errors (kind, message)
      select 'error', 'flood' from generate_series(1, 600)`);
    await as(db, "authenticated");
    const ok = await db.query<{ ok: boolean }>(
      `select public.report_client_error('error', 'one more') as ok`,
    );
    expect(ok.rows[0]?.ok).toBe(false);
  });
});

describe("hourly alert queries", () => {
  it("find new crashes, known spikes and server errors in the last hour", async () => {
    const db = await database();
    await db.exec(clientErrorsSql);
    await db.exec(`
      insert into public.client_errors (kind, message, platform, repeats, received_at) values
        ('error', 'brand new', 'web-phone', 12, now() - interval '5 minutes'),
        ('error', 'known', 'web-desktop', 40, now() - interval '5 minutes'),
        ('error', 'known', 'web-desktop', 1, now() - interval '2 days'),
        ('react', 'known spike', 'ios-app', 150, now() - interval '10 minutes'),
        ('react', 'known spike', 'ios-app', 1, now() - interval '3 days'),
        ('server', 'upload.flow.failed', 'server-production', 6, now() - interval '20 minutes'),
        ('server', 'old', 'server-production', 50, now() - interval '3 hours');
    `);
    const spikes = await db.query<{ message: string; times: number; seen_before: boolean }>(
      CRASH_SPIKE_SQL,
    );
    expect(spikes.rows.map((r) => [r.message, r.times, r.seen_before])).toEqual([
      ["known spike", 150, true],
      ["brand new", 12, false],
    ]);
    const server = await db.query<{ n: number }>(SERVER_ERRORS_SQL);
    expect(server.rows[0]?.n).toBe(6);
  });
});

describe("profile name for Kal Voe / Google / Microsoft sign-ins", () => {
  it("uses display_name, then full_name, then name, then the email prefix", async () => {
    const db = await database();
    await db.exec(`
      create schema auth;
      create schema app_private;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
      create table public.profiles (
        id uuid primary key, email text, display_name text,
        updated_at timestamptz default now()
      );
    `);
    await db.exec(profileNameSql);
    await db.exec(profileNameSkipEmailsSql);
    await db.exec(`
      create trigger create_profile_for_user after insert on auth.users
      for each row execute function app_private.create_profile_for_user();
      insert into auth.users values
        ('00000000-0000-4000-8000-000000000001', 'a@x.co', '{"display_name":"Dee"}'),
        ('00000000-0000-4000-8000-000000000002', 'b@x.co', '{"full_name":"Bea Full","name":"B"}'),
        ('00000000-0000-4000-8000-000000000003', 'c@x.co', '{"name":"Cee","full_name":"  "}'),
        ('00000000-0000-4000-8000-000000000004', 'dave@x.co', '{}'),
        ('00000000-0000-4000-8000-000000000005', 'erin@x.co', '{"name":"erin@x.co"}'),
        ('00000000-0000-4000-8000-000000000006', 'fay@x.co', '{"full_name":"fay@x.co","name":"Fay"}');
    `);
    const names = await db.query<{ display_name: string }>(
      "select display_name from public.profiles order by id",
    );
    expect(names.rows.map((r) => r.display_name)).toEqual([
      "Dee",
      "Bea Full",
      "Cee",
      "dave",
      "erin",
      "Fay",
    ]);
  });
});
