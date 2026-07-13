import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const ids = {
  personalOwner: "00000000-0000-0000-0000-000000000001",
  outsider: "00000000-0000-0000-0000-000000000002",
  removedCreator: "00000000-0000-0000-0000-000000000003",
  organizationMember: "00000000-0000-0000-0000-000000000004",
  organization: "10000000-0000-0000-0000-000000000001",
  personalWalkthrough: "20000000-0000-0000-0000-000000000001",
  organizationWalkthrough: "20000000-0000-0000-0000-000000000002",
  personalFloor: "30000000-0000-0000-0000-000000000001",
  organizationFloor: "30000000-0000-0000-0000-000000000002",
  legacyDeleteNode: "40000000-0000-0000-0000-000000000001",
  enforcedDeleteNode: "40000000-0000-0000-0000-000000000002",
  rollbackDeleteNode: "40000000-0000-0000-0000-000000000003",
  removedCreatorNode: "40000000-0000-0000-0000-000000000004",
  memberNode: "40000000-0000-0000-0000-000000000005",
  memberDeleteNode: "40000000-0000-0000-0000-000000000006",
  duplicateNoteNewest: "50000000-0000-0000-0000-000000000001",
  duplicateNoteOlder: "50000000-0000-0000-0000-000000000002",
  organizationCollaboratorNote: "50000000-0000-0000-0000-000000000003",
  transitionDrawingNote: "50000000-0000-0000-0000-000000000004",
  deletedNoPathNote: "50000000-0000-0000-0000-000000000005",
  media: "60000000-0000-0000-0000-000000000001",
  organizationCollaboratorMedia: "60000000-0000-0000-0000-000000000002",
  recording: "70000000-0000-0000-0000-000000000001",
  organizationRecording: "70000000-0000-0000-0000-000000000002",
  audioRange: "80000000-0000-0000-0000-000000000001",
  crossLinkedAudioRange: "80000000-0000-0000-0000-000000000002",
  noteLink: "90000000-0000-0000-0000-000000000001",
  crossLinkedNoteLink: "90000000-0000-0000-0000-000000000002",
  floorAssetCollision: "a0000000-0000-0000-0000-000000000001",
  postExpandFloorAssetCollision: "a0000000-0000-0000-0000-000000000002",
  personalNodeType: "b0000000-0000-0000-0000-000000000001",
  organizationNodeType: "b0000000-0000-0000-0000-000000000002",
};

const mediaPath = `${ids.personalOwner}/walkthroughs/${ids.personalWalkthrough}/nodes/${ids.legacyDeleteNode}/media/${ids.media}.png`;
const organizationMediaPath = `${ids.removedCreator}/walkthroughs/${ids.organizationWalkthrough}/nodes/${ids.memberDeleteNode}/media/${ids.organizationCollaboratorMedia}.jpg`;
const transitionDrawingPath = `${ids.personalOwner}/walkthroughs/${ids.personalWalkthrough}/nodes/${ids.enforcedDeleteNode}/drawings/${ids.transitionDrawingNote}.png`;

const [expandSql, enforceSql, rollbackSql] = await Promise.all([
  latestSql("supabase/migrations", "_kal_187_node_authorization_expand.sql"),
  latestSql("supabase/contract", "_kal_187_node_authorization_enforce.sql"),
  latestSql(
    "supabase/contract/rollback",
    "_kal_187_node_authorization_relax.sql",
  ),
]);

const db = await PGlite.create();

try {
  await db.exec(bootstrapSql());
  await db.exec(seedSql());
  await db.exec(expandSql);

  await assertExpandBackfill();
  await assertCanonicalPathGuards();
  await assertActorAndTenantSemantics();
  await assertAtomicNoteUpserts();
  await assertOrganizationCascadeSemantics();
  await assertLegacyDeleteCompatibility();
  await assertCleanupClaimLifecycle();

  await db.exec(enforceSql);
  await assertContractEnforcement();

  await db.exec(rollbackSql);
  await assertRollbackCompatibility();

  console.log("KAL-187 PostgreSQL harness passed (expand/code/enforce/rollback).");
} finally {
  await db.close();
}

async function latestSql(directory, suffix) {
  const fullDirectory = join(repoRoot, directory);
  const file = (await readdir(fullDirectory))
    .filter((name) => name.endsWith(suffix))
    .sort()
    .at(-1);
  assert(file, `Missing ${suffix}`);
  return readFile(join(fullDirectory, file), "utf8");
}

async function asRole(role, actorId, operation) {
  await db.exec(`set role ${role};`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
    actorId ?? "",
  ]);
  try {
    return await operation();
  } finally {
    await db.exec("reset role;");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

async function asActor(actorId, operation) {
  return asRole("authenticated", actorId, operation);
}

async function scalar(sql, params = []) {
  const result = await db.query(sql, params, { rowMode: "array" });
  return result.rows[0]?.[0];
}

async function expectRejected(operation, pattern) {
  await assert.rejects(operation, pattern);
}

async function assertExpandBackfill() {
  assert.equal(
    await scalar(
      `select count(*)::int from public.notes
       where walkthrough_id = $1 and node_id = $2 and owner_id = $3
         and floor_id is null and deleted_at is null`,
      [
        ids.personalWalkthrough,
        ids.legacyDeleteNode,
        ids.personalOwner,
      ],
    ),
    1,
  );
  assert.equal(
    await scalar(
      `select id::text from public.notes
       where walkthrough_id = $1 and node_id = $2 and owner_id = $3
         and floor_id is null and deleted_at is null`,
      [
        ids.personalWalkthrough,
        ids.legacyDeleteNode,
        ids.personalOwner,
      ],
    ),
    ids.duplicateNoteNewest,
  );
  assert.equal(
    await scalar(
      `select storage_path from private.node_storage_objects
       where source_table = 'media_assets' and source_id = $1`,
      [ids.media],
    ),
    mediaPath,
  );
}

async function assertCanonicalPathGuards() {
  await expectRejected(
    () =>
      db.query(
        `insert into public.floor_assets (
           id, owner_id, walkthrough_id, storage_path, deleted_at
         ) values ($1, $2, $3, $4, null)`,
        [
          ids.postExpandFloorAssetCollision,
          ids.personalOwner,
          ids.personalWalkthrough,
          mediaPath,
        ],
      ),
    /Storage path is reserved for a note or media source/,
  );

  await asActor(ids.personalOwner, async () => {
    await expectRejected(
      () =>
        db.query(
          `update public.media_assets
           set storage_path = $1
           where id = $2`,
          [
            `${ids.personalOwner}/walkthroughs/${ids.personalWalkthrough}/floors/victim.pdf`,
            ids.media,
          ],
        ),
      /Storage path is immutable/,
    );

    await expectRejected(
      () =>
        db.query(
          `insert into public.media_assets (
             id, owner_id, organization_id, walkthrough_id, floor_id, node_id,
             client_id, kind, storage_path, captured_at_ms
           ) values (
             '60000000-0000-0000-0000-000000000099', $1, null, $2, $3, $4,
             'attack', 'photo', $5, 1
           )`,
          [
            ids.personalOwner,
            ids.personalWalkthrough,
            ids.personalFloor,
            ids.legacyDeleteNode,
            `${ids.personalOwner}/walkthroughs/${ids.personalWalkthrough}/nodes/${ids.legacyDeleteNode}/media/not-the-source.png`,
          ],
        ),
      /Storage path is not canonical/,
    );

    await db.query(
      `insert into public.notes (
         id, owner_id, organization_id, walkthrough_id, node_id, client_id,
         input_kind, text, drawing_path, deleted_at
       ) values ($1, $2, null, $3, $4, 'transition-note', 'typed', '', null, null)`,
      [
        ids.transitionDrawingNote,
        ids.personalOwner,
        ids.personalWalkthrough,
        ids.enforcedDeleteNode,
      ],
    );
    await db.query(
      `update public.notes
       set drawing_path = $1, deleted_at = now()
       where id = $2`,
      [transitionDrawingPath, ids.transitionDrawingNote],
    );
    await db.query(
      `insert into public.notes (
         id, owner_id, organization_id, walkthrough_id, node_id, client_id,
         input_kind, text, drawing_path, deleted_at
       ) values ($1, $2, null, $3, $4, 'deleted-note', 'typed', '', null, now())`,
      [
        ids.deletedNoPathNote,
        ids.personalOwner,
        ids.personalWalkthrough,
        ids.rollbackDeleteNode,
      ],
    );
    await expectRejected(
      () =>
        db.query(
          `update public.notes set drawing_path = $1 where id = $2`,
          [
            `${ids.personalOwner}/walkthroughs/${ids.personalWalkthrough}/nodes/${ids.rollbackDeleteNode}/drawings/${ids.deletedNoPathNote}.png`,
            ids.deletedNoPathNote,
          ],
        ),
      /Cannot attach Storage to a deleted source/,
    );
  });

  assert.equal(
    await scalar(
      `select count(*)::int
       from private.node_storage_cleanup_jobs q
       join private.node_storage_objects o on o.id = q.storage_object_id
       where o.source_id = $1 and q.status = 'pending'`,
      [ids.transitionDrawingNote],
    ),
    1,
  );

  await asActor(ids.personalOwner, async () => {
    await expectRejected(
      () =>
        db.query(
          `update public.media_assets set deleted_at = now() where id = $1`,
          [ids.media],
        ),
      /Storage path is still active/,
    );
  });
  assert.equal(
    await scalar("select deleted_at is null from public.media_assets where id = $1", [
      ids.media,
    ]),
    true,
  );
  await db.query("delete from public.floor_assets where id = $1", [
    ids.floorAssetCollision,
  ]);
}

async function assertActorAndTenantSemantics() {
  await asActor(ids.outsider, async () => {
    await expectRejected(
      () =>
        db.query(
          `select * from public.create_node_with_auto_name(
             $1, $2, $3, 'spoof', 0, 0.5, 0.5, null
           )`,
          [ids.personalWalkthrough, ids.personalFloor, ids.personalOwner],
        ),
      /(owner does not match authenticated actor|walkthrough unavailable)/,
    );
  });

  await asActor(ids.removedCreator, async () => {
    await expectRejected(
      () =>
        db.query(
          `select * from public.create_node_with_auto_name(
             $1, $2, 'removed', 0, 0.5, 0.5, $3
           )`,
          [
            ids.organizationWalkthrough,
            ids.organizationFloor,
            ids.organizationNodeType,
          ],
        ),
      /walkthrough unavailable/,
    );
  });

  await asActor(ids.organizationMember, async () => {
    const inserted = await db.query(
      `select id::text from public.create_node_with_auto_name(
         $1, $2, 'member-create', 0, 0.5, 0.5, $3
       )`,
      [
        ids.organizationWalkthrough,
        ids.organizationFloor,
        ids.organizationNodeType,
      ],
    );
    const created = await db.query(
      `select owner_id::text, organization_id::text
       from public.nodes where id = $1`,
      [inserted.rows[0]?.id],
    );
    assert.deepEqual(created.rows[0], {
      owner_id: ids.organizationMember,
      organization_id: ids.organization,
    });

    await expectRejected(
      () =>
        db.query("select * from public.delete_node_with_cleanup($1)", [
          ids.removedCreatorNode,
        ]),
      /node deletion unavailable/,
    );
  });
}

async function assertAtomicNoteUpserts() {
  await asActor(ids.organizationMember, async () => {
    await db.query(
      "select * from public.upsert_node_note($1, $2, 'stylus', 'race-a')",
      [ids.memberNode, '{"type":"doc","content":[]}'],
    );
    await db.query(
      "select * from public.upsert_node_note($1, $2, 'typed', 'race-b')",
      [ids.memberNode, '{"type":"doc","content":[{"type":"paragraph"}]}'],
    );
    await db.query(
      "select * from public.upsert_walkthrough_note($1, $2, 'walk-a')",
      [ids.organizationWalkthrough, '{"type":"doc","content":[]}'],
    );
    await db.query(
      "select * from public.upsert_walkthrough_note($1, $2, 'walk-b')",
      [
        ids.organizationWalkthrough,
        '{"type":"doc","content":[{"type":"paragraph"}]}',
      ],
    );
  });

  assert.equal(
    await scalar(
      `select count(*)::int from public.notes
       where walkthrough_id = $1 and node_id = $2 and owner_id = $3
         and floor_id is null and deleted_at is null`,
      [
        ids.organizationWalkthrough,
        ids.memberNode,
        ids.organizationMember,
      ],
    ),
    1,
  );
  assert.equal(
    await scalar(
      `select count(*)::int from public.notes
       where walkthrough_id = $1 and node_id is null and floor_id is null
         and owner_id = $2 and deleted_at is null`,
      [ids.organizationWalkthrough, ids.organizationMember],
    ),
    1,
  );
  assert.equal(
    await scalar(
      `select input_kind from public.notes
       where node_id = $1 and owner_id = $2 and deleted_at is null`,
      [ids.memberNode, ids.organizationMember],
    ),
    "typed",
  );
}

async function assertOrganizationCascadeSemantics() {
  await asActor(ids.organizationMember, async () => {
    await db.query("select * from public.delete_node_with_cleanup($1)", [
      ids.memberDeleteNode,
    ]);
  });

  for (const [table, id] of [
    ["nodes", ids.memberDeleteNode],
    ["notes", ids.organizationCollaboratorNote],
    ["note_links", ids.crossLinkedNoteLink],
    ["media_assets", ids.organizationCollaboratorMedia],
    ["audio_ranges", ids.crossLinkedAudioRange],
  ]) {
    assert.equal(
      await scalar(`select deleted_at is not null from public.${table} where id = $1`, [
        id,
      ]),
      true,
    );
  }
}

async function assertLegacyDeleteCompatibility() {
  await asActor(ids.personalOwner, async () => {
    const result = await db.query(
      `update public.nodes set deleted_at = now()
       where id = $1 and owner_id = $2 returning id::text`,
      [ids.legacyDeleteNode, ids.personalOwner],
    );
    assert.equal(result.rows[0]?.id, ids.legacyDeleteNode);
  });

  for (const [table, id] of [
    ["notes", ids.duplicateNoteNewest],
    ["note_links", ids.noteLink],
    ["media_assets", ids.media],
    ["audio_ranges", ids.audioRange],
  ]) {
    assert.equal(
      await scalar(`select deleted_at is not null from public.${table} where id = $1`, [
        id,
      ]),
      true,
    );
  }
  assert.equal(
    await scalar(
      `select count(*)::int
       from private.node_storage_cleanup_jobs q
       join private.node_storage_objects o on o.id = q.storage_object_id
       where o.source_table = 'media_assets' and o.source_id = $1
         and q.status = 'pending'`,
      [ids.media],
    ),
    1,
  );
}

async function assertCleanupClaimLifecycle() {
  let jobIds;
  await asRole("service_role", null, async () => {
    const claimed = await db.query(
      `select * from public.claim_node_storage_cleanup_jobs(
         'harness-worker', null::uuid[], 50, 300
       )`,
    );
    assert.equal(claimed.rows.length, 3);
    assert.deepEqual(
      new Set(claimed.rows.map((row) => row.storage_path)),
      new Set([mediaPath, organizationMediaPath, transitionDrawingPath]),
    );
    jobIds = claimed.rows.map((row) => row.id);
    const completed = await db.query(
      `select * from public.complete_node_storage_cleanup_jobs(
         $1::uuid[], 'harness-worker'
       )`,
      [jobIds],
    );
    assert.deepEqual(
      new Set(completed.rows.map((row) => row.job_id)),
      new Set(jobIds),
    );
  });

  assert.equal(
    await scalar(
      `select count(*)::int from private.node_storage_objects o
       join private.node_storage_cleanup_jobs q on q.storage_object_id = o.id
       where q.id = any($1::uuid[]) and o.state = 'completed'`,
      [jobIds],
    ),
    3,
  );
}

async function assertContractEnforcement() {
  await asActor(ids.personalOwner, async () => {
    await expectRejected(
      () =>
        db.query("update public.nodes set deleted_at = now() where id = $1", [
          ids.enforcedDeleteNode,
        ]),
      /node deletion must use the cleanup boundary/,
    );

    await db.query("select * from public.delete_node_with_cleanup($1)", [
      ids.enforcedDeleteNode,
    ]);
    assert.equal(
      await scalar("select deleted_at is not null from public.nodes where id = $1", [
        ids.enforcedDeleteNode,
      ]),
      true,
    );

    await expectRejected(
      () =>
        db.query("delete from public.notes where owner_id = $1", [
          ids.personalOwner,
        ]),
      /permission denied/,
    );
  });
}

async function assertRollbackCompatibility() {
  await asActor(ids.personalOwner, async () => {
    const result = await db.query(
      `update public.nodes set deleted_at = now()
       where id = $1 returning id::text`,
      [ids.rollbackDeleteNode],
    );
    assert.equal(result.rows[0]?.id, ids.rollbackDeleteNode);
  });
}

function bootstrapSql() {
  return `
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;

    create schema auth;
    create schema private;
    create schema storage;
    create schema app_private;

    create function auth.uid()
    returns uuid
    language sql
    stable
    as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create function storage.foldername(p_name text)
    returns text[]
    language sql
    immutable
    as $$
      select string_to_array(p_name, '/')
    $$;

    create function app_private.set_updated_at()
    returns trigger
    language plpgsql
    as $$
    begin
      new.updated_at = clock_timestamp();
      return new;
    end;
    $$;

    create table auth.users (id uuid primary key);
    create table public.organizations (id uuid primary key);
    create table public.organization_members (
      id uuid primary key default gen_random_uuid(),
      organization_id uuid not null,
      user_id uuid not null,
      role text not null,
      status text not null,
      unique (organization_id, user_id)
    );
    create table public.walkthroughs (
      id uuid primary key,
      owner_id uuid not null,
      organization_id uuid,
      deleted_at timestamptz
    );
    create table public.floors (
      id uuid primary key,
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      deleted_at timestamptz
    );
    create table public.floor_assets (
      id uuid primary key,
      owner_id uuid not null,
      walkthrough_id uuid not null,
      storage_path text not null,
      deleted_at timestamptz
    );
    create table public.node_types (
      id uuid primary key,
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid,
      icon_storage_path text,
      deleted_at timestamptz
    );
    create table public.nodes (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      floor_id uuid not null,
      node_type_id uuid,
      client_id text not null,
      title text not null,
      page_index integer not null default 0,
      x_pct numeric not null default 0,
      y_pct numeric not null default 0,
      created_during_recording_id uuid,
      updated_at timestamptz not null default now(),
      deleted_at timestamptz
    );
    create table public.notes (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      floor_id uuid,
      node_id uuid,
      client_id text not null,
      input_kind text not null check (input_kind in ('typed', 'freehand')),
      text text,
      drawing_path text,
      created_during_recording_id uuid,
      updated_at timestamptz not null default now(),
      deleted_at timestamptz
    );
    create table public.note_links (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      note_id uuid not null,
      node_id uuid not null,
      updated_at timestamptz not null default now(),
      deleted_at timestamptz
    );
    create table public.media_assets (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      floor_id uuid,
      node_id uuid,
      client_id text not null,
      kind text not null,
      storage_path text not null unique,
      captured_at_ms bigint not null,
      created_during_recording_id uuid,
      updated_at timestamptz not null default now(),
      deleted_at timestamptz
    );
    create table public.audio_recordings (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      storage_path text,
      started_at timestamptz not null,
      ended_at timestamptz,
      deleted_at timestamptz
    );
    create table public.audio_ranges (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      recording_id uuid not null,
      node_id uuid,
      media_asset_id uuid,
      updated_at timestamptz not null default now(),
      deleted_at timestamptz
    );
    create table public.annotations (
      id uuid primary key default gen_random_uuid(),
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      floor_id uuid,
      deleted_at timestamptz
    );
    create table public.transcripts (
      id uuid primary key default gen_random_uuid(),
      storage_path text,
      deleted_at timestamptz
    );
    create table public.movement_paths (
      id uuid primary key default gen_random_uuid(),
      path_storage_path text,
      deleted_at timestamptz
    );
    create table public.tts_assets (
      id uuid primary key default gen_random_uuid(),
      storage_path text,
      deleted_at timestamptz
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null,
      name text not null
    );

    create trigger set_nodes_updated_at before update on public.nodes
      for each row execute function app_private.set_updated_at();
    create trigger set_notes_updated_at before update on public.notes
      for each row execute function app_private.set_updated_at();

    create function private.user_can_write_walkthrough(
      p_user_id uuid,
      p_walkthrough_id uuid
    ) returns boolean
    language sql
    security definer
    set search_path = ''
    stable
    as $$
      select exists (
        select 1 from public.walkthroughs w
        where w.id = p_walkthrough_id and w.deleted_at is null
          and (
            w.owner_id = p_user_id
            or exists (
              select 1 from public.organization_members m
              where m.organization_id = w.organization_id
                and m.user_id = p_user_id and m.status = 'active'
            )
          )
      )
    $$;
    create function private.current_user_can_write_walkthrough(
      p_walkthrough_id uuid
    ) returns boolean
    language sql
    security definer
    set search_path = ''
    stable
    as $$
      select private.user_can_write_walkthrough(
        (select auth.uid()), p_walkthrough_id
      )
    $$;
    grant execute on function private.current_user_can_write_walkthrough(uuid)
      to authenticated;

    alter table public.walkthroughs enable row level security;
    alter table public.floors enable row level security;
    alter table public.node_types enable row level security;
    alter table public.nodes enable row level security;
    alter table public.notes enable row level security;
    alter table public.note_links enable row level security;
    alter table public.media_assets enable row level security;
    alter table public.audio_recordings enable row level security;
    alter table public.audio_ranges enable row level security;
    alter table public.annotations enable row level security;
    alter table storage.objects enable row level security;

    create policy walkthrough_access on public.walkthroughs
      for select to authenticated
      using (private.current_user_can_write_walkthrough(id));
    create policy floor_access on public.floors
      for all to authenticated
      using (private.current_user_can_write_walkthrough(walkthrough_id))
      with check (private.current_user_can_write_walkthrough(walkthrough_id));
    create policy node_type_access on public.node_types
      for all to authenticated
      using (
        (walkthrough_id is not null and
          private.current_user_can_write_walkthrough(walkthrough_id))
        or (walkthrough_id is null and (
          owner_id = (select auth.uid())
          or exists (
            select 1 from public.organization_members m
            where m.organization_id = node_types.organization_id
              and m.user_id = (select auth.uid()) and m.status = 'active'
          )
        ))
      )
      with check (true);
    create policy nodes_owner_or_org_all on public.nodes
      for all to authenticated
      using (private.current_user_can_write_walkthrough(walkthrough_id))
      with check (private.current_user_can_write_walkthrough(walkthrough_id));
    create policy notes_owner_or_org_all on public.notes
      for all to authenticated
      using (private.current_user_can_write_walkthrough(walkthrough_id))
      with check (private.current_user_can_write_walkthrough(walkthrough_id));
    create policy note_links_owner_or_org_all on public.note_links
      for all to authenticated
      using (private.current_user_can_write_walkthrough(walkthrough_id))
      with check (private.current_user_can_write_walkthrough(walkthrough_id));
    create policy media_assets_owner_or_org_all on public.media_assets
      for all to authenticated
      using (private.current_user_can_write_walkthrough(walkthrough_id))
      with check (private.current_user_can_write_walkthrough(walkthrough_id));
    create policy audio_recordings_access on public.audio_recordings
      for all to authenticated
      using (private.current_user_can_write_walkthrough(walkthrough_id))
      with check (private.current_user_can_write_walkthrough(walkthrough_id));
    create policy audio_ranges_owner_or_org_all on public.audio_ranges
      for all to authenticated
      using (private.current_user_can_write_walkthrough(walkthrough_id))
      with check (private.current_user_can_write_walkthrough(walkthrough_id));
    create policy annotations_owner_or_org_all on public.annotations
      for all to authenticated
      using (private.current_user_can_write_walkthrough(walkthrough_id))
      with check (private.current_user_can_write_walkthrough(walkthrough_id));
    create policy walkthrough_assets_owner_insert on storage.objects
      for insert to authenticated with check (true);

    -- Mirrors 20260504011655_enterprise_accounts_v1.sql. Without this earlier
    -- grant, invoker RPCs cannot resolve the narrowly granted private helpers.
    grant usage on schema public, auth, private, storage to authenticated;
    grant select, insert, update, delete on all tables in schema public
      to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
  `;
}

function seedSql() {
  return `
    insert into auth.users (id) values
      ('${ids.personalOwner}'),
      ('${ids.outsider}'),
      ('${ids.removedCreator}'),
      ('${ids.organizationMember}');
    insert into public.organizations (id) values ('${ids.organization}');
    insert into public.organization_members (
      organization_id, user_id, role, status
    ) values
      ('${ids.organization}', '${ids.removedCreator}', 'owner', 'removed'),
      ('${ids.organization}', '${ids.organizationMember}', 'member', 'active');
    insert into public.walkthroughs (
      id, owner_id, organization_id, deleted_at
    ) values
      ('${ids.personalWalkthrough}', '${ids.personalOwner}', null, null),
      ('${ids.organizationWalkthrough}', '${ids.removedCreator}', '${ids.organization}', null);
    insert into public.floors (
      id, owner_id, organization_id, walkthrough_id, deleted_at
    ) values
      ('${ids.personalFloor}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}', null),
      ('${ids.organizationFloor}', '${ids.removedCreator}', '${ids.organization}', '${ids.organizationWalkthrough}', null);
    insert into public.floor_assets (
      id, owner_id, walkthrough_id, storage_path, deleted_at
    ) values (
      '${ids.floorAssetCollision}', '${ids.personalOwner}',
      '${ids.personalWalkthrough}', '${mediaPath}', null
    );
    insert into public.node_types (
      id, owner_id, organization_id, walkthrough_id, deleted_at
    ) values
      ('${ids.personalNodeType}', '${ids.personalOwner}', null, null, null),
      ('${ids.organizationNodeType}', '${ids.removedCreator}', '${ids.organization}', null, null);
    insert into public.nodes (
      id, owner_id, organization_id, walkthrough_id, floor_id, node_type_id,
      client_id, title, page_index, x_pct, y_pct, deleted_at
    ) values
      ('${ids.legacyDeleteNode}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}', '${ids.personalFloor}', '${ids.personalNodeType}', 'legacy-delete', 'Legacy delete', 0, 0.1, 0.1, null),
      ('${ids.enforcedDeleteNode}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}', '${ids.personalFloor}', '${ids.personalNodeType}', 'enforced-delete', 'Enforced delete', 0, 0.2, 0.2, null),
      ('${ids.rollbackDeleteNode}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}', '${ids.personalFloor}', '${ids.personalNodeType}', 'rollback-delete', 'Rollback delete', 0, 0.3, 0.3, null),
      ('${ids.removedCreatorNode}', '${ids.removedCreator}', '${ids.organization}', '${ids.organizationWalkthrough}', '${ids.organizationFloor}', '${ids.organizationNodeType}', 'removed-node', 'Removed creator node', 0, 0.4, 0.4, null),
      ('${ids.memberNode}', '${ids.organizationMember}', '${ids.organization}', '${ids.organizationWalkthrough}', '${ids.organizationFloor}', '${ids.organizationNodeType}', 'member-node', 'Member node', 0, 0.5, 0.5, null),
      ('${ids.memberDeleteNode}', '${ids.organizationMember}', '${ids.organization}', '${ids.organizationWalkthrough}', '${ids.organizationFloor}', '${ids.organizationNodeType}', 'member-delete', 'Member delete', 0, 0.6, 0.6, null);
    insert into public.notes (
      id, owner_id, organization_id, walkthrough_id, floor_id, node_id,
      client_id, input_kind, text, updated_at, deleted_at
    ) values
      ('${ids.duplicateNoteNewest}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}', null, '${ids.legacyDeleteNode}', 'note-new', 'typed', 'new', '2026-01-02T00:00:00Z', null),
      ('${ids.duplicateNoteOlder}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}', null, '${ids.legacyDeleteNode}', 'note-old', 'typed', 'old', '2026-01-01T00:00:00Z', null),
      ('${ids.organizationCollaboratorNote}', '${ids.removedCreator}', '${ids.organization}', '${ids.organizationWalkthrough}', null, '${ids.memberDeleteNode}', 'org-note', 'typed', 'legacy collaborator note', '2026-01-01T00:00:00Z', null);
    insert into public.note_links (
      id, owner_id, organization_id, walkthrough_id, note_id, node_id, deleted_at
    ) values
      (
        '${ids.noteLink}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}',
        '${ids.duplicateNoteNewest}', '${ids.legacyDeleteNode}', null
      ),
      (
        '${ids.crossLinkedNoteLink}', '${ids.removedCreator}', '${ids.organization}',
        '${ids.organizationWalkthrough}', '${ids.organizationCollaboratorNote}',
        '${ids.memberNode}', null
      );
    insert into public.media_assets (
      id, owner_id, organization_id, walkthrough_id, floor_id, node_id,
      client_id, kind, storage_path, captured_at_ms, deleted_at
    ) values
      (
        '${ids.media}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}',
        '${ids.personalFloor}', '${ids.legacyDeleteNode}', 'media', 'photo',
        '${mediaPath}', 1, null
      ),
      (
        '${ids.organizationCollaboratorMedia}', '${ids.removedCreator}',
        '${ids.organization}', '${ids.organizationWalkthrough}',
        '${ids.organizationFloor}', '${ids.memberDeleteNode}', 'org-media', 'photo',
        '${organizationMediaPath}', 2, null
      );
    insert into public.audio_recordings (
      id, owner_id, organization_id, walkthrough_id, storage_path,
      started_at, ended_at, deleted_at
    ) values
      (
        '${ids.recording}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}',
        null, '2026-01-01T00:00:00Z', '2026-01-01T00:01:00Z', null
      ),
      (
        '${ids.organizationRecording}', '${ids.removedCreator}', '${ids.organization}',
        '${ids.organizationWalkthrough}', null, '2026-01-01T00:00:00Z',
        '2026-01-01T00:01:00Z', null
      );
    insert into public.audio_ranges (
      id, owner_id, organization_id, walkthrough_id, recording_id,
      node_id, media_asset_id, deleted_at
    ) values
      (
        '${ids.audioRange}', '${ids.personalOwner}', null, '${ids.personalWalkthrough}',
        '${ids.recording}', '${ids.legacyDeleteNode}', '${ids.media}', null
      ),
      (
        '${ids.crossLinkedAudioRange}', '${ids.removedCreator}', '${ids.organization}',
        '${ids.organizationWalkthrough}', '${ids.organizationRecording}',
        '${ids.memberNode}', '${ids.organizationCollaboratorMedia}', null
      );
  `;
}
