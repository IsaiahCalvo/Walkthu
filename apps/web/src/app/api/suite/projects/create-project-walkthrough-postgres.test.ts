import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const migration = readFileSync(new URL(
  "../../../../../../../supabase/migrations/20261207220000_create_project_walkthrough.sql",
  import.meta.url,
), "utf8");

const project = "00000000-0000-4000-8000-000000000001";
const owner = "00000000-0000-4000-8000-000000000002";
const editor = "00000000-0000-4000-8000-000000000003";
const viewer = "00000000-0000-4000-8000-000000000004";
const outsider = "00000000-0000-4000-8000-000000000005";
const quotaEditor = "00000000-0000-4000-8000-000000000007";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema walkthru;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
    $$;
    create function auth.uid() returns uuid language sql stable as $$
      select (auth.jwt() ->> 'sub')::uuid
    $$;
    create table public.projects (id uuid primary key, user_id uuid not null);
    create table public.project_collaborators (project_id uuid, user_id uuid, role text, status text);
    create function public.user_can_access_project(uuid, text)
    returns boolean language sql stable security definer set search_path = '' as $$
      select exists (select 1 from public.projects where id = $1 and user_id = auth.uid())
        or exists (
          select 1 from public.project_collaborators
          where project_id = $1 and user_id = auth.uid() and status = 'active'
            and (role = 'editor' or ($2 = 'viewer' and role = 'viewer'))
        )
    $$;
    create table walkthru.walkthroughs (
      id uuid primary key, owner_id uuid not null, client_id text not null, name text not null,
      deleted_at timestamptz, archived_at timestamptz
    );
    create table public.walkthroughs (like walkthru.walkthroughs including all);
    create table public.project_walkthroughs (
      project_id uuid not null references public.projects(id),
      walkthrough_id uuid not null references walkthru.walkthroughs(id),
      added_by uuid not null,
      primary key (project_id, walkthrough_id)
    );
    alter table public.project_walkthroughs enable row level security;
    alter table walkthru.walkthroughs enable row level security;
    grant usage on schema auth, walkthru to authenticated;
    grant select, insert on walkthru.walkthroughs to authenticated;
    grant insert on public.project_walkthroughs, public.walkthroughs to authenticated;
    create policy walkthroughs_canonical_read on walkthru.walkthroughs for select to authenticated
      using (owner_id = auth.uid() and deleted_at is null);
    create policy walkthroughs_canonical_insert on walkthru.walkthroughs for insert to authenticated
      with check (owner_id = auth.uid());
    create policy project_walkthroughs_insert on public.project_walkthroughs for insert to authenticated
      with check (
        public.user_can_access_project(project_id, 'editor')
        and exists (select 1 from walkthru.walkthroughs w where w.id = walkthrough_id and w.deleted_at is null)
      );
    insert into public.projects values ('${project}', '${owner}');
    insert into public.project_collaborators values
      ('${project}', '${editor}', 'editor', 'active'),
      ('${project}', '${quotaEditor}', 'editor', 'active'),
      ('${project}', '${viewer}', 'viewer', 'active');
  `);
  await db.exec(migration);
}, 30_000);

afterAll(() => db.close());

async function createWalkthrough(actor: string, options?: { limit?: number; guest?: boolean }) {
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: actor, is_anonymous: options?.guest ?? false }),
  ]);
  await db.exec("set role authenticated");
  try {
    const { rows } = await db.query<{ id: string }>(
      "select public.create_project_walkthrough($1, $2) as id", [project, options?.limit ?? null],
    );
    return rows[0].id;
  } finally {
    await db.exec("reset role");
  }
}

it("reproduces the project-link rejection when creation uses the default public schema", async () => {
  const id = "00000000-0000-4000-8000-000000000006";
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: owner })]);
  await db.exec("begin; set local role authenticated");
  try {
    await db.query(
      "insert into walkthroughs (id, owner_id, client_id, name) values ($1, $2, $1::uuid::text, 'Wrong schema')", [id, owner],
    );
    // The link policy cannot see the walkthrough in the public schema.
    await expect(db.query(
      "insert into public.project_walkthroughs values ($1, $2, $3)", [project, id, owner],
    )).rejects.toMatchObject({ code: "42501" });
  } finally {
    await db.exec("rollback");
  }
});

it.each([["owner", owner], ["editor", editor]])(
  "creates a linked walkthrough owned by the project %s",
  async (_, actor) => {
    const id = await createWalkthrough(actor);
    expect((await db.query(`
      select w.owner_id, w.client_id, w.name, pw.project_id, pw.added_by
      from public.project_walkthroughs pw
      join walkthru.walkthroughs w on w.id = pw.walkthrough_id
      where w.id = $1
    `, [id])).rows).toEqual([{
      owner_id: actor, client_id: id, name: "Untitled walkthrough", project_id: project, added_by: actor,
    }]);
    expect((await db.query("select id from public.walkthroughs")).rows).toEqual([]);
  },
);

it.each([["non-member", outsider], ["viewer", viewer], ["guest session", editor]])(
  "rejects a %s before either row is written",
  async (role, actor) => {
    const walks = await db.query("select id from walkthru.walkthroughs order by id");
    const links = await db.query("select walkthrough_id from public.project_walkthroughs order by walkthrough_id");
    await expect(createWalkthrough(actor, { guest: role === "guest session" })).rejects.toMatchObject({ code: "PT403" });
    expect(await db.query("select id from walkthru.walkthroughs order by id")).toEqual(walks);
    expect(await db.query("select walkthrough_id from public.project_walkthroughs order by walkthrough_id")).toEqual(links);
  },
);

it("gives signed-out callers no execute permission", async () => {
  await db.exec("set role anon");
  try {
    await expect(db.query("select public.create_project_walkthrough($1, null)", [project]))
      .rejects.toMatchObject({ code: "42501" });
  } finally {
    await db.exec("reset role");
  }
});

it("checks the cap in the shared walkthrough schema and excludes archived and deleted rows", async () => {
  await db.query(`
    insert into walkthru.walkthroughs (id, owner_id, client_id, name, deleted_at, archived_at)
    values (gen_random_uuid(), $1, 'active', 'Active', null, null),
           (gen_random_uuid(), $1, 'deleted', 'Deleted', now(), null),
           (gen_random_uuid(), $1, 'archived', 'Archived', null, now())
  `, [quotaEditor]);
  await expect(createWalkthrough(quotaEditor, { limit: 2 })).resolves.toEqual(expect.any(String));
  await expect(createWalkthrough(quotaEditor, { limit: 2 })).rejects.toMatchObject({ code: "PT409" });
});

it("rolls back the walkthrough when its project link fails", async () => {
  const walks = await db.query("select id from walkthru.walkthroughs order by id");
  await db.query("alter table public.project_walkthroughs add constraint block_new_link check (false) not valid");
  try {
    await expect(createWalkthrough(editor)).rejects.toMatchObject({ code: "23514" });
    expect(await db.query("select id from walkthru.walkthroughs order by id")).toEqual(walks);
  } finally {
    await db.query("alter table public.project_walkthroughs drop constraint block_new_link");
  }
});
