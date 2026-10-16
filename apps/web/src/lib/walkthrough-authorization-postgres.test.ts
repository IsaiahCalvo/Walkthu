import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const sql = (path: string) => readFileSync(join(repoRoot, path), "utf8");
const baselineSql = sql(
  "apps/web/src/test/audio-rollout-postgres-baseline.sql",
);
const authorizationBaselineSql = sql(
  "apps/web/src/test/walkthrough-authorization-postgres-baseline.sql",
);
const expandSql = sql(
  "supabase/migrations/20260712022000_audio_upload_quota_reservations.sql",
);
const contractSql = sql(
  "supabase/contract/20260712023000_server_validated_audio_finalization.sql",
);
const authorizationSql = sql(
  "supabase/migrations/20260714060852_kal_187_canonical_org_walkthrough_access.sql",
);
const performanceSql = sql(
  "supabase/migrations/20260714150933_kal_326_consolidate_rls_performance_policies.sql",
);

const ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORG_OWNER = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const REMOVED_CREATOR = "44444444-4444-4444-8444-444444444444";
const OUTSIDER = "55555555-5555-4555-8555-555555555555";
const PERSONAL_OWNER = "66666666-6666-4666-8666-666666666666";
const COLLABORATOR = "67676767-6767-4767-8767-676767676767";
const ORG_WALKTHROUGH = "77777777-7777-4777-8777-777777777777";
const PERSONAL_WALKTHROUGH = "88888888-8888-4888-8888-888888888888";
const DELETED_WALKTHROUGH = "99999999-9999-4999-8999-999999999999";
const MEDIA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEDIA_PATH = `${ORG_OWNER}/walkthroughs/${ORG_WALKTHROUGH}/media/${MEDIA}.jpg`;
const LEGACY_MEDIA = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const LEGACY_MEDIA_PATH = `${REMOVED_CREATOR}/legacy/${LEGACY_MEDIA}.jpg`;
const NODE_TYPE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const ORPHANED_MEDIA = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const ORPHANED_MEDIA_PATH = `${REMOVED_CREATOR}/legacy/${ORPHANED_MEDIA}.jpg`;
const PENDING_WALKTHROUGH = "12121212-1212-4212-8212-121212121212";
const PENDING_FLOOR = "13131313-1313-4313-8313-131313131313";
const PENDING_ASSET = "14141414-1414-4414-8414-141414141414";
const PENDING_PATH = `${MEMBER}/walkthroughs/${PENDING_WALKTHROUGH}/source/${PENDING_ASSET}.pdf`;
const FINALIZED_WALKTHROUGH = "15151515-1515-4515-8515-151515151515";
const FINALIZED_FLOOR = "16161616-1616-4616-8616-161616161616";
const FINALIZED_ASSET = "17171717-1717-4717-8717-171717171717";
const AI_RECORDING = "19191919-1919-4919-8919-191919191919";
const TRANSCRIPTION_JOB_ONE = "20202020-2020-4020-8020-202020202020";
const TRANSCRIPTION_ATTEMPT_ONE = "21212121-2121-4121-8121-212121212121";
const RAW_TRANSCRIPT_ONE = "22222222-2222-4222-8222-222222222223";
const CLEAN_TRANSCRIPT_ONE = "23232323-2323-4323-8323-232323232323";
const TRANSCRIPTION_JOB_TWO = "24242424-2424-4424-8424-242424242424";
const TRANSCRIPTION_ATTEMPT_TWO = "25252525-2525-4525-8525-252525252525";
const RAW_TRANSCRIPT_TWO = "26262626-2626-4626-8626-262626262626";
const CLEAN_TRANSCRIPT_TWO = "27272727-2727-4727-8727-272727272727";
const MEETING_JOB_ONE = "30303030-3030-4030-8030-303030303030";
const MEETING_ATTEMPT_ONE = "31313131-3131-4131-8131-313131313131";
const INSIGHT_ONE = "32323232-3232-4232-8232-323232323232";
const ACTION_ONE = "33333333-3333-4333-8333-333333333334";
const MEETING_JOB_TWO = "34343434-3434-4434-8434-343434343434";
const MEETING_ATTEMPT_TWO = "35353535-3535-4535-8535-353535353535";
const INSIGHT_TWO = "36363636-3636-4636-8636-363636363636";
const ACTION_TWO = "37373737-3737-4737-8737-373737373737";
const MEETING_JOB_THREE = "38383838-3838-4838-8838-383838383838";
const MEETING_ATTEMPT_THREE = "39393939-3939-4939-8939-393939393939";
const INSIGHT_THREE = "40404040-4040-4040-8040-404040404040";
const ACTION_THREE = "41414141-4141-4141-8141-414141414141";
const SCAFFOLD_WALKTHROUGH = "42424242-4242-4242-8242-424242424242";
const SCAFFOLD_FLOOR = "43434343-4343-4343-8343-434343434343";
const SCAFFOLD_ASSET = "44444444-4444-4444-8444-444444444445";
const SCAFFOLD_PATH = `${MEMBER}/${SCAFFOLD_WALKTHROUGH}/source/${SCAFFOLD_ASSET}/v1/floor.pdf`;
const SCAFFOLD_REBOUND_PATH = `${MEMBER}/${SCAFFOLD_WALKTHROUGH}/source/${SCAFFOLD_ASSET}/v1/floor-final.pdf`;
const SOURCE_UPDATED_AT = "2026-07-14T12:00:00.000Z";
const EDIT_RECORDING = "46464646-4646-4646-8646-464646464646";
const EDIT_TRANSCRIPT = "47474747-4747-4747-8747-474747474747";
const EDIT_INSIGHT = "48484848-4848-4848-8848-484848484848";
const EDIT_OLD_PATH = `${MEMBER}/walkthroughs/${ORG_WALKTHROUGH}/transcripts/${EDIT_RECORDING}/${EDIT_TRANSCRIPT}/r3.txt`;
const EDIT_MEMBER_PATH = `${MEMBER}/walkthroughs/${ORG_WALKTHROUGH}/transcripts/${EDIT_RECORDING}/${EDIT_TRANSCRIPT}/r4-member.txt`;
const EDIT_ADMIN_PATH = `${ADMIN}/walkthroughs/${ORG_WALKTHROUGH}/transcripts/${EDIT_RECORDING}/${EDIT_TRANSCRIPT}/r4-admin.txt`;
const LEGACY_NOTE_NODE = "49494949-4949-4949-8949-494949494949";
const RACE_NOTE_NODE = "50505050-5050-4050-8050-505050505050";
const LEGACY_NODE_NOTE_OLD = "51515151-5151-4151-8151-515151515151";
const LEGACY_NODE_NOTE_NEW = "52525252-5252-4252-8252-525252525252";
const LEGACY_WALK_NOTE_OLD = "53535353-5353-4353-8353-535353535353";
const LEGACY_WALK_NOTE_NEW = "54545454-5454-4454-8454-545454545454";

const databases: PGlite[] = [];
let preparedDatabase: PGlite | undefined;

// WASM startup is fixture work: cold readiness exceeded the assertion deadline.
// Keep migration/security SQL in each test, and retain a fresh database per case.
beforeEach(async () => {
  preparedDatabase = new PGlite();
  databases.push(preparedDatabase);
  await preparedDatabase.waitReady;
}, 30_000);


afterEach(async () => {
  preparedDatabase = undefined;
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-187 canonical walkthrough authorization", () => {
  it("is one transaction and refuses to precede the KAL-321 contract", async () => {
    const executable = authorizationSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));
    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(executable.filter((line) => /^begin;$/i.test(line))).toHaveLength(1);
    expect(executable.filter((line) => /^commit;$/i.test(line))).toHaveLength(
      1,
    );

    const transcriptionPublisher = authorizationSql.slice(
      authorizationSql.indexOf(
        "create or replace function public.publish_transcription_job_outputs",
      ),
      authorizationSql.indexOf(
        "create or replace function public.publish_meeting_notes_job_outputs",
      ),
    );
    const transcriptLock = transcriptionPublisher.indexOf(
      "from public.transcripts transcript",
    );
    const transcriptSupersede = transcriptionPublisher.indexOf(
      "update public.transcripts transcript",
    );
    const insightSupersede = transcriptionPublisher.indexOf(
      "update public.transcript_insights insight",
    );
    const actionSupersede = transcriptionPublisher.indexOf(
      "update public.action_items item",
    );
    const cueSupersede = transcriptionPublisher.indexOf(
      "update public.transcript_cues cue",
    );
    expect(transcriptLock).toBeGreaterThan(-1);
    expect(transcriptLock).toBeLessThan(transcriptSupersede);
    expect(transcriptSupersede).toBeLessThan(insightSupersede);
    expect(insightSupersede).toBeLessThan(actionSupersede);
    expect(actionSupersede).toBeLessThan(cueSupersede);

    const noteUpsert = authorizationSql.slice(
      authorizationSql.indexOf(
        "create or replace function public.upsert_walkthrough_note_content",
      ),
      authorizationSql.indexOf(
        "revoke all on function public.upsert_walkthrough_note_content",
      ),
    );
    const nodeTargetLock = noteUpsert.indexOf("perform 1 from public.nodes node");
    const targetShareLock = noteUpsert.indexOf("for share", nodeTargetLock);
    const noteInsert = noteUpsert.indexOf("insert into public.notes", targetShareLock);
    expect(nodeTargetLock).toBeGreaterThan(-1);
    expect(targetShareLock).toBeGreaterThan(nodeTargetLock);
    expect(noteInsert).toBeGreaterThan(targetShareLock);

    const database = await createDatabase();
    await database.exec(expandSql);
    await expect(database.exec(authorizationSql)).rejects.toThrow(
      "requires the KAL-321 restrictive contract",
    );
    await database.exec("rollback");
  });

  it("repairs the production transcript insight organization schema", async () => {
    const database = await deployedDatabase();
    const schema = await one<{
      column_exists: boolean;
      index_exists: boolean;
    }>(
      database,
      `select
         exists (
           select 1 from information_schema.columns
           where table_schema = 'public'
             and table_name = 'transcript_insights'
             and column_name = 'organization_id'
         ) column_exists,
         to_regclass(
           'public.transcript_insights_organization_id_idx'
         ) is not null index_exists`,
    );
    expect(schema).toEqual({ column_exists: true, index_exists: true });
  });

  it("consolidates public RLS policies without direct auth init plans", async () => {
    const executable = performanceSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));
    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(performanceSql).toContain("(select auth.uid())");
    expect(performanceSql).toContain("(select auth.jwt()) ->> 'email'");
    expect(performanceSql).not.toContain("select auth.jwt() ->>");

    const database = await deployedDatabase();
    const contentTables = [
      "action_items",
      "annotations",
      "audio_ranges",
      "audio_recordings",
      "floor_assets",
      "floors",
      "media_assets",
      "movement_paths",
      "node_types",
      "nodes",
      "note_links",
      "notes",
      "transcript_cues",
      "transcript_insights",
      "transcripts",
      "tts_assets",
    ];
    const policies = await database.query<{
      tablename: string;
      policyname: string;
      cmd: string;
      roles: string[];
    }>(`
      select tablename, policyname, cmd, roles
      from pg_policies
      where schemaname = 'public'
        and permissive = 'PERMISSIVE'
        and tablename = any(array[${contentTables
          .map((table) => `'${table}'`)
          .join(", ")}])
      order by tablename, cmd, policyname
    `);
    for (const table of contentTables) {
      const tablePolicies = policies.rows.filter(
        (policy) => policy.tablename === table,
      );
      expect(tablePolicies.map((policy) => policy.cmd).sort(), table).toEqual(
        table === "audio_recordings"
          ? ["INSERT", "SELECT", "UPDATE"]
          : ["DELETE", "INSERT", "SELECT", "UPDATE"],
      );
      expect(tablePolicies.every((policy) => policy.roles.includes("authenticated"))).toBe(
        true,
      );
      expect(tablePolicies.every((policy) => policy.policyname.includes("canonical"))).toBe(
        true,
      );
    }

    const overlaps = await database.query<{ count: number }>(`
      with expanded as (
        select tablename, role_name, operation, count(*) policy_count
        from pg_policies
        cross join lateral unnest(roles) role_name
        cross join lateral unnest(
          case cmd
            when 'ALL' then array['SELECT', 'INSERT', 'UPDATE', 'DELETE']
            else array[cmd]
          end
        ) operation
        where schemaname = 'public'
          and permissive = 'PERMISSIVE'
          and role_name = 'authenticated'
          and tablename in (
            ${[...contentTables, "walkthrough_shares", "template_share_invites"]
              .map((table) => `'${table}'`)
              .join(", ")}
          )
        group by tablename, role_name, operation
        having count(*) > 1
      )
      select count(*)::integer count from expanded
    `);
    expect(overlaps.rows).toEqual([{ count: 0 }]);

    const boundaryPolicies = await database.query<{
      policyname: string;
      cmd: string;
      qual: string | null;
      with_check: string | null;
    }>(`
      select policyname, cmd, qual, with_check
      from pg_policies
      where schemaname = 'public'
        and tablename in (
          'organization_invites',
          'template_share_invites',
          'walkthrough_shares'
        )
      order by policyname
    `);
    expect(
      boundaryPolicies.rows.map(({ policyname, cmd }) => ({ policyname, cmd })),
    ).toEqual([
      {
        policyname: "organization_invites_select_admin_or_self",
        cmd: "SELECT",
      },
      { policyname: "template_share_invites_canonical_read", cmd: "SELECT" },
      {
        policyname: "template_share_invites_canonical_update",
        cmd: "UPDATE",
      },
      { policyname: "template_share_invites_sender_insert", cmd: "INSERT" },
      { policyname: "walkthrough_shares_canonical_delete", cmd: "DELETE" },
      { policyname: "walkthrough_shares_canonical_insert", cmd: "INSERT" },
      { policyname: "walkthrough_shares_canonical_read", cmd: "SELECT" },
      { policyname: "walkthrough_shares_canonical_update", cmd: "UPDATE" },
    ]);
    for (const policy of boundaryPolicies.rows) {
      const source = `${policy.qual ?? ""} ${policy.with_check ?? ""}`;
      if (source.includes("auth.jwt()")) {
        expect(source, policy.policyname).not.toContain("auth.jwt() ->>");
      }
    }
  });

  it("rolls back the entire consolidation when cutover fails", async () => {
    const database = await authorizedDatabase();
    const forcedFailure = performanceSql.replace(
      /\ncommit;\s*$/i,
      "\nselect private.kal_326_force_failure();\ncommit;",
    );
    await expect(database.exec(forcedFailure)).rejects.toThrow(
      "kal_326_force_failure",
    );
    await database.exec("rollback");

    const policies = await database.query<{ policyname: string }>(`
      select policyname
      from pg_policies
      where schemaname = 'public' and tablename = 'floors'
      order by policyname
    `);
    expect(policies.rows).toEqual([
      { policyname: "floors_owner_or_org_all" },
    ]);
  });

  it("retains KAL-321 audio attribution and no-client-delete guards", async () => {
    const database = await deployedDatabase();
    const recordingId = "58585858-5858-4858-8858-585858585858";

    await becomeAuthenticated(database, MEMBER);
    await expect(
      database.exec(`
        insert into public.audio_recordings(
          id, owner_id, organization_id, walkthrough_id, client_id, started_at
        ) values (
          '${recordingId}', '${OUTSIDER}', '${ORG}', '${ORG_WALKTHROUGH}',
          '${recordingId}', now()
        );
      `),
    ).rejects.toThrow();
    await database.exec(`
      insert into public.audio_recordings(
        id, owner_id, organization_id, walkthrough_id, client_id, started_at
      ) values (
        '${recordingId}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
        '${recordingId}', now()
      );
    `);
    await expect(
      database.exec(
        `delete from public.audio_recordings where id = '${recordingId}'`,
      ),
    ).rejects.toThrow("permission denied");
  });

  it("preserves invite, share, anonymous, and service-role boundaries", async () => {
    const database = await deployedDatabase();
    const templateInvite = "56565656-5656-4656-8656-565656565656";
    const orgInvite = "57575757-5757-4757-8757-575757575757";

    await becomeServiceRole(database);
    await database.exec(`
      insert into public.template_share_invites(
        id, sender_id, recipient_email, status
      ) values (
        '${templateInvite}', '${ORG_OWNER}', 'recipient@example.com', 'pending'
      );
      insert into public.organization_invites(
        id, organization_id, invited_email
      ) values (
        '${orgInvite}', '${ORG}', 'org-invitee@example.com'
      );
      insert into public.walkthrough_shares(
        owner_id, walkthrough_id, invitee_user_id, invitee_email, revoked_at
      ) values (
        '${ORG_OWNER}', '${ORG_WALKTHROUGH}', '${OUTSIDER}',
        'revoked@example.com', now()
      );
    `);

    await becomeAuthenticated(database, ORG_OWNER, "sender@example.com");
    expect(
      await database.query(`select id from public.template_share_invites`),
    ).toMatchObject({ rows: [{ id: templateInvite }] });
    expect(
      await database.query(`select id from public.organization_invites`),
    ).toMatchObject({ rows: [{ id: orgInvite }] });

    await becomeAuthenticated(database, OUTSIDER, "recipient@example.com");
    const accepted = await database.exec(`
      update public.template_share_invites
      set status = 'accepted', accepted_by = '${OUTSIDER}'
      where id = '${templateInvite}';
    `);
    expect(accepted.at(-1)?.affectedRows).toBe(1);
    expect(
      await database.query(`select id from public.walkthrough_shares`),
    ).toMatchObject({ rows: [] });
    expect(
      await database.query(
        `select id from public.walkthroughs where id = '${ORG_WALKTHROUGH}'`,
      ),
    ).toMatchObject({ rows: [] });

    await becomeAuthenticated(database, REMOVED_CREATOR, "other@example.com");
    expect(
      await database.query(`select id from public.template_share_invites`),
    ).toMatchObject({ rows: [] });
    expect(
      await database.query(`select id from public.organization_invites`),
    ).toMatchObject({ rows: [] });

    await becomeAuthenticated(
      database,
      REMOVED_CREATOR,
      "org-invitee@example.com",
    );
    expect(
      await database.query(`select id from public.organization_invites`),
    ).toMatchObject({ rows: [{ id: orgInvite }] });

    await becomeAnon(database);
    await expect(
      database.query(`select id from public.template_share_invites`),
    ).rejects.toThrow("permission denied");

    await becomeServiceRole(database);
    expect(
      await database.query(`select id from public.template_share_invites`),
    ).toMatchObject({ rows: [{ id: templateInvite }] });
  });

  it("enforces the actor matrix across rows, sharing, and Storage", async () => {
    const database = await deployedDatabase();

    for (const actorId of [ORG_OWNER, ADMIN, MEMBER]) {
      await becomeAuthenticated(database, actorId);
      const update = await database.exec(`
        update public.media_assets set deleted_at = deleted_at
        where id = '${MEDIA}';
      `);
      expect(update.at(-1)?.affectedRows).toBe(1);
    }

    await becomeAuthenticated(database, MEMBER);
    const inserted = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await database.exec(`
      insert into public.media_assets(
        id, owner_id, organization_id, walkthrough_id, storage_path
      ) values (
        '${inserted}', '${MEMBER}', null, '${ORG_WALKTHROUGH}', null
      );
    `);
    const canonicalized = await one<{ organization_id: string }>(
      database,
      `select organization_id from public.media_assets where id = '${inserted}'`,
    );
    expect(canonicalized.organization_id).toBe(ORG);
    await expect(
      database.exec(`
        update public.node_types set walkthrough_id = null
        where id = '${NODE_TYPE}';
      `),
    ).rejects.toThrow("child row identity is immutable");
    const orphanReference = await database.exec(`
      update public.media_assets set storage_path = null
      where id = '${ORPHANED_MEDIA}';
    `);
    expect(orphanReference.at(-1)?.affectedRows).toBe(1);
    await expect(
      database.exec(`
        insert into public.share_links(
          owner_id, walkthrough_id, token_hash
        ) values ('${MEMBER}', '${ORG_WALKTHROUGH}', 'member-denied');
      `),
    ).rejects.toThrow();

    const storageUpsert = await database.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${MEDIA_PATH}', '{"size": 96}')
      on conflict(bucket_id, name) do update
      set metadata = excluded.metadata;
    `);
    expect(storageUpsert.at(-1)?.affectedRows).toBe(1);
    const storageDelete = await database.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets' and name = '${MEDIA_PATH}';
    `);
    expect(storageDelete.at(-1)?.affectedRows).toBe(1);

    await expect(
      database.query(`select public.rollback_unfinished_walkthrough_upload(
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${MEMBER}'
      )`),
    ).rejects.toThrow("permission denied");
    await becomeServiceRole(database);
    await database.exec(`
      insert into private.walkthrough_upload_scaffolds(
        walkthrough_id, floor_id, asset_id, actor_id, storage_path, status
      ) values (
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${MEMBER}', '${PENDING_PATH}', 'pending'
      );
    `);
    await expect(
      database.query(`select public.rollback_unfinished_walkthrough_upload(
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${REMOVED_CREATOR}'
      )`),
    ).rejects.toThrow("rollback authorization failed");
    const otherMemberRollback = await one<{ storage_path: string | null }>(
      database,
      `select public.rollback_unfinished_walkthrough_upload(
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${ADMIN}'
      ) storage_path`,
    );
    expect(otherMemberRollback.storage_path).toBeNull();
    await database.exec(`
      insert into public.nodes(id, owner_id, organization_id, walkthrough_id)
      values (
        '18181818-1818-4818-8818-181818181818', '${MEMBER}', '${ORG}',
        '${PENDING_WALKTHROUGH}'
      );
    `);
    const usedScaffoldRollback = await one<{ storage_path: string | null }>(
      database,
      `select public.rollback_unfinished_walkthrough_upload(
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${MEMBER}'
      ) storage_path`,
    );
    expect(usedScaffoldRollback.storage_path).toBeNull();
    await database.exec(`
      delete from public.nodes
      where id = '18181818-1818-4818-8818-181818181818';
      insert into public.sync_operations(walkthrough_id)
      values ('${PENDING_WALKTHROUGH}');
    `);
    const syncedScaffoldRollback = await one<{ storage_path: string | null }>(
      database,
      `select public.rollback_unfinished_walkthrough_upload(
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${MEMBER}'
      ) storage_path`,
    );
    expect(syncedScaffoldRollback.storage_path).toBeNull();
    await database.exec(`
      delete from public.sync_operations
      where walkthrough_id = '${PENDING_WALKTHROUGH}';
      insert into public.floors(
        id, owner_id, organization_id, walkthrough_id, deleted_at
      ) values (
        '45454545-4545-4545-8545-454545454545', '${MEMBER}', '${ORG}',
        '${PENDING_WALKTHROUGH}', now()
      );
    `);
    const deletedExtraFloorRollback = await one<{
      storage_path: string | null;
    }>(
      database,
      `select public.rollback_unfinished_walkthrough_upload(
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${MEMBER}'
      ) storage_path`,
    );
    expect(deletedExtraFloorRollback.storage_path).toBeNull();
    await database.exec(`
      delete from public.floors
      where id = '45454545-4545-4545-8545-454545454545';
    `);
    const finalizedRollback = await one<{ storage_path: string | null }>(
      database,
      `select public.rollback_unfinished_walkthrough_upload(
        '${FINALIZED_WALKTHROUGH}', '${FINALIZED_FLOOR}', '${FINALIZED_ASSET}',
        '${MEMBER}'
      ) storage_path`,
    );
    expect(finalizedRollback.storage_path).toBeNull();
    const pendingRollback = await one<{ storage_path: string | null }>(
      database,
      `select public.rollback_unfinished_walkthrough_upload(
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${MEMBER}'
      ) storage_path`,
    );
    expect(pendingRollback.storage_path).toBe(PENDING_PATH);
    const rolledBackParent = await one<{ deleted: boolean }>(
      database,
      `select deleted_at is not null deleted from public.walkthroughs
       where id = '${PENDING_WALKTHROUGH}'`,
    );
    expect(rolledBackParent.deleted).toBe(true);
    const rollbackTombstone = await one<{
      object_names: string[];
      pending: boolean;
    }>(
      database,
      `select object_names, status = 'pending' and purge_after > now() pending
       from public.walkthrough_deletion_tombstones
       where walkthrough_id = '${PENDING_WALKTHROUGH}'`,
    );
    expect(rollbackTombstone).toEqual({
      object_names: [PENDING_PATH],
      pending: true,
    });
    await expect(
      database.exec(`
        insert into storage.objects(bucket_id, name, metadata)
        values ('walkthrough-assets', '${PENDING_PATH}', '{"size": 64}');
      `),
    ).rejects.toThrow("deleted walkthrough rejects new Storage bytes");

    await becomeAuthenticated(database, ORG_OWNER);
    await database.exec(`
      insert into public.walkthrough_shares(
        owner_id, walkthrough_id, invitee_user_id, invitee_email
      ) values (
        '${ORG_OWNER}', '${ORG_WALKTHROUGH}', '${OUTSIDER}',
        'existing@example.com'
      );
    `);

    await becomeAuthenticated(database, ADMIN);
    await expect(
      database.exec(`
        update public.walkthrough_shares set owner_id = '${ADMIN}'
        where walkthrough_id = '${ORG_WALKTHROUGH}'
          and invitee_email = 'existing@example.com';
      `),
    ).rejects.toThrow("share identity is immutable");
    const adminInviteUpdate = await database.exec(`
      update public.walkthrough_shares set revoked_at = null
      where walkthrough_id = '${ORG_WALKTHROUGH}'
        and invitee_email = 'existing@example.com';
    `);
    expect(adminInviteUpdate.at(-1)?.affectedRows).toBe(1);
    await expect(
      database.exec(`
        insert into public.share_links(
          owner_id, walkthrough_id, token_hash
        ) values ('${ADMIN}', '${ORG_WALKTHROUGH}', 'admin-allowed');
        insert into public.walkthrough_shares(
          owner_id, walkthrough_id, invitee_user_id, invitee_email
        ) values (
          '${ADMIN}', '${ORG_WALKTHROUGH}', '${OUTSIDER}',
          'outside@example.com'
        );
      `),
    ).resolves.toBeDefined();

    await becomeAuthenticated(database, OUTSIDER);
    const invited = await database.query<{ id: string }>(`
      select id from public.walkthroughs where id = '${ORG_WALKTHROUGH}'
    `);
    expect(invited.rows).toEqual([{ id: ORG_WALKTHROUGH }]);
    const invitedUpdate = await database.exec(`
      update public.media_assets set deleted_at = now() where id = '${MEDIA}';
    `);
    expect(invitedUpdate.at(-1)?.affectedRows).toBe(0);

    await becomeAuthenticated(database, REMOVED_CREATOR);
    const removedRead = await database.query<{ id: string }>(`
      select id from public.walkthroughs where id = '${ORG_WALKTHROUGH}'
    `);
    expect(removedRead.rows).toEqual([]);
    const removedUpdate = await database.exec(`
      update public.media_assets set deleted_at = now() where id = '${MEDIA}';
    `);
    expect(removedUpdate.at(-1)?.affectedRows).toBe(0);
    const removedLegacyRead = await database.query<{ name: string }>(`
      select name from storage.objects
      where bucket_id = 'walkthrough-assets'
        and name = '${LEGACY_MEDIA_PATH}'
    `);
    expect(removedLegacyRead.rows).toEqual([]);
    const removedLegacyDelete = await database.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets'
        and name = '${LEGACY_MEDIA_PATH}';
    `);
    expect(removedLegacyDelete.at(-1)?.affectedRows).toBe(0);
    const removedOrphanRead = await database.query<{ name: string }>(`
      select name from storage.objects
      where bucket_id = 'walkthrough-assets'
        and name = '${ORPHANED_MEDIA_PATH}'
    `);
    expect(removedOrphanRead.rows).toEqual([]);
    const removedOrphanDelete = await database.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets'
        and name = '${ORPHANED_MEDIA_PATH}';
    `);
    expect(removedOrphanDelete.at(-1)?.affectedRows).toBe(0);
    await expect(
      database.query(`
        select private.walkthrough_storage_object_is_referenced(
          '${LEGACY_MEDIA_PATH}'
        )
      `),
    ).rejects.toThrow("permission denied");

    await becomeAuthenticated(database, ADMIN);
    const adminLegacyDelete = await database.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets'
        and name = '${LEGACY_MEDIA_PATH}';
    `);
    expect(adminLegacyDelete.at(-1)?.affectedRows).toBe(1);

    await becomeAuthenticated(database, PERSONAL_OWNER);
    const personalManage = await one<{ allowed: boolean }>(
      database,
      `select private.current_user_can_manage_walkthrough(
        '${PERSONAL_WALKTHROUGH}'
      ) allowed`,
    );
    expect(personalManage.allowed).toBe(true);
    const deletedWrite = await one<{ allowed: boolean }>(
      database,
      `select private.current_user_can_write_walkthrough(
        '${DELETED_WALKTHROUGH}'
      ) allowed`,
    );
    expect(deletedWrite.allowed).toBe(false);
  });

  it("requires and consumes a server-minted upload scaffold proof", async () => {
    const database = await deployedDatabase();
    const createStatement = `select public.create_walkthrough_upload_scaffold(
      '${SCAFFOLD_WALKTHROUGH}', '${SCAFFOLD_FLOOR}', '${SCAFFOLD_ASSET}',
      '${MEMBER}', '${ORG}', 'walk-client', 'floor-client', 'asset-client',
      'Pending floor', 'pdf', '${SCAFFOLD_PATH}', 'floor.pdf'
    ) created`;

    await becomeAuthenticated(database, MEMBER);
    await expect(database.query(createStatement)).rejects.toThrow(
      "permission denied",
    );

    await becomeServiceRole(database);
    const created = await one<{ created: boolean }>(database, createStatement);
    expect(created.created).toBe(true);
    await database.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${SCAFFOLD_PATH}', '{"size": 64}');
    `);
    const pending = await one<{ status: string; active: boolean }>(
      database,
      `select s.status, f.active_asset_id is not null active
       from private.walkthrough_upload_scaffolds s
       join public.floors f on f.id = s.floor_id
       where s.walkthrough_id = '${SCAFFOLD_WALKTHROUGH}'`,
    );
    expect(pending).toEqual({ status: "pending", active: false });

    await expect(
      database.query(`select * from public.schedule_walkthrough_deletions(
        array['${SCAFFOLD_WALKTHROUGH}'::uuid], '${MEMBER}'
      )`),
    ).rejects.toThrow("walkthrough deletion authorization failed");

    for (const actorId of [ORG_OWNER, ADMIN, COLLABORATOR]) {
      await becomeAuthenticated(database, actorId);
      const hidden = await one<{
        walkthroughs: number;
        floors: number;
        assets: number;
        objects: number;
      }>(
        database,
        `select
          (select count(*)::integer from public.walkthroughs
           where id = '${SCAFFOLD_WALKTHROUGH}') walkthroughs,
          (select count(*)::integer from public.floors
           where id = '${SCAFFOLD_FLOOR}') floors,
          (select count(*)::integer from public.floor_assets
           where id = '${SCAFFOLD_ASSET}') assets,
          (select count(*)::integer from storage.objects
           where bucket_id = 'walkthrough-assets'
             and name = '${SCAFFOLD_PATH}') objects`,
      );
      expect(hidden).toEqual({
        walkthroughs: 0,
        floors: 0,
        assets: 0,
        objects: 0,
      });
      const overwrite = await database.exec(`
        update storage.objects set metadata = '{"size": 128}'
        where bucket_id = 'walkthrough-assets' and name = '${SCAFFOLD_PATH}';
      `);
      expect(overwrite.at(-1)?.affectedRows).toBe(0);
      const deletion = await database.exec(`
        delete from storage.objects
        where bucket_id = 'walkthrough-assets' and name = '${SCAFFOLD_PATH}';
      `);
      expect(deletion.at(-1)?.affectedRows).toBe(0);
    }

    await becomeAuthenticated(database, MEMBER);
    const actorAccess = await one<{
      walkthroughs: number;
      floors: number;
      assets: number;
      objects: number;
    }>(
      database,
      `select
        (select count(*)::integer from public.walkthroughs
         where id = '${SCAFFOLD_WALKTHROUGH}') walkthroughs,
        (select count(*)::integer from public.floors
         where id = '${SCAFFOLD_FLOOR}') floors,
        (select count(*)::integer from public.floor_assets
         where id = '${SCAFFOLD_ASSET}') assets,
        (select count(*)::integer from storage.objects
         where bucket_id = 'walkthrough-assets'
           and name = '${SCAFFOLD_PATH}') objects`,
    );
    expect(actorAccess).toEqual({
      walkthroughs: 1,
      floors: 1,
      assets: 1,
      objects: 1,
    });
    const actorOverwrite = await database.exec(`
      update storage.objects set metadata = '{"size": 96}'
      where bucket_id = 'walkthrough-assets' and name = '${SCAFFOLD_PATH}';
    `);
    expect(actorOverwrite.at(-1)?.affectedRows).toBe(1);
    const actorDelete = await database.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets' and name = '${SCAFFOLD_PATH}';
    `);
    expect(actorDelete.at(-1)?.affectedRows).toBe(1);
    await database.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${SCAFFOLD_PATH}', '{"size": 64}');
    `);
    await expect(
      database.exec(`update public.floors set active_asset_id = null
        where id = '${SCAFFOLD_FLOOR}'`),
    ).rejects.toThrow("pending upload scaffold is server-managed");
    await expect(
      database.exec(`delete from public.floor_assets
        where id = '${SCAFFOLD_ASSET}'`),
    ).rejects.toThrow("pending upload scaffold is server-managed");

    await becomeServiceRole(database);
    const rebound = await one<{ rebound: boolean }>(
      database,
      `select public.rebind_walkthrough_upload_scaffold_path(
        '${SCAFFOLD_WALKTHROUGH}', '${SCAFFOLD_FLOOR}', '${SCAFFOLD_ASSET}',
        '${MEMBER}', '${SCAFFOLD_REBOUND_PATH}'
      ) rebound`,
    );
    expect(rebound.rebound).toBe(true);
    await database.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${SCAFFOLD_REBOUND_PATH}', '{"size": 64}');
    `);
    const finalized = await one<{ finalized: boolean }>(
      database,
      `select public.finalize_walkthrough_upload_scaffold(
        '${SCAFFOLD_WALKTHROUGH}', '${SCAFFOLD_FLOOR}', '${SCAFFOLD_ASSET}',
        '${MEMBER}', '${SCAFFOLD_REBOUND_PATH}'
      ) finalized`,
    );
    expect(finalized.finalized).toBe(true);
    const finalizedState = await one<{ status: string; active_asset_id: string }>(
      database,
      `select s.status, f.active_asset_id
       from private.walkthrough_upload_scaffolds s
       join public.floors f on f.id = s.floor_id
       where s.walkthrough_id = '${SCAFFOLD_WALKTHROUGH}'`,
    );
    expect(finalizedState).toEqual({
      status: "finalized",
      active_asset_id: SCAFFOLD_ASSET,
    });

    await becomeAuthenticated(database, COLLABORATOR);
    const collaboratorAccess = await one<{
      walkthroughs: number;
      floors: number;
      assets: number;
      objects: number;
    }>(
      database,
      `select
        (select count(*)::integer from public.walkthroughs
         where id = '${SCAFFOLD_WALKTHROUGH}') walkthroughs,
        (select count(*)::integer from public.floors
         where id = '${SCAFFOLD_FLOOR}') floors,
        (select count(*)::integer from public.floor_assets
         where id = '${SCAFFOLD_ASSET}') assets,
        (select count(*)::integer from storage.objects
         where bucket_id = 'walkthrough-assets'
           and name = '${SCAFFOLD_REBOUND_PATH}') objects`,
    );
    expect(collaboratorAccess).toEqual({
      walkthroughs: 1,
      floors: 1,
      assets: 1,
      objects: 1,
    });
    const collaboratorOverwrite = await database.exec(`
      update storage.objects set metadata = '{"size": 128}'
      where bucket_id = 'walkthrough-assets'
        and name = '${SCAFFOLD_REBOUND_PATH}';
    `);
    expect(collaboratorOverwrite.at(-1)?.affectedRows).toBe(1);

    await becomeAuthenticated(database, MEMBER);
    const mutablePresentationState = await database.exec(`
      update public.floors set active_asset_id = null
      where id = '${SCAFFOLD_FLOOR}';
    `);
    expect(mutablePresentationState.at(-1)?.affectedRows).toBe(1);
    await becomeServiceRole(database);
    const deniedRollback = await one<{ storage_path: string | null }>(
      database,
      `select public.rollback_unfinished_walkthrough_upload(
        '${SCAFFOLD_WALKTHROUGH}', '${SCAFFOLD_FLOOR}', '${SCAFFOLD_ASSET}',
        '${MEMBER}'
      ) storage_path`,
    );
    expect(deniedRollback.storage_path).toBeNull();
    const parentStillLive = await one<{ live: boolean }>(
      database,
      `select deleted_at is null live from public.walkthroughs
       where id = '${SCAFFOLD_WALKTHROUGH}'`,
    );
    expect(parentStillLive.live).toBe(true);
  });

  it("commits transcript cue edits atomically with revision CAS", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);
    await database.exec(`
      insert into public.audio_recordings(
        id, owner_id, organization_id, walkthrough_id, client_id,
        storage_path, started_at, ended_at, updated_at
      ) values (
        '${EDIT_RECORDING}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
        '${EDIT_RECORDING}',
        '${MEMBER}/walkthroughs/${ORG_WALKTHROUGH}/recordings/${EDIT_RECORDING}.webm',
        now() - interval '1 minute', now(), now()
      );
      insert into public.transcripts(
        id, owner_id, organization_id, walkthrough_id, recording_id, kind,
        storage_path, revision, is_current, updated_at
      ) values (
        '${EDIT_TRANSCRIPT}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
        '${EDIT_RECORDING}', 'cleaned', '${EDIT_OLD_PATH}', 3, true, now()
      );
      insert into public.transcript_cues(
        owner_id, organization_id, walkthrough_id, recording_id,
        transcript_id, cue_index, start_ms, end_ms, text
      ) values (
        '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}', '${EDIT_RECORDING}',
        '${EDIT_TRANSCRIPT}', 0, 0, 1000, 'Original'
      );
      insert into public.transcript_insights(
        id, owner_id, organization_id, walkthrough_id, recording_id,
        transcript_id, source_transcript_id, source_transcript_revision
      ) values (
        '${EDIT_INSIGHT}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
        '${EDIT_RECORDING}', '${EDIT_TRANSCRIPT}', '${EDIT_TRANSCRIPT}', 3
      );
      insert into storage.objects(bucket_id, name, metadata) values
        ('walkthrough-assets', '${EDIT_OLD_PATH}', '{"size": 8}'),
        ('walkthrough-assets', '${EDIT_MEMBER_PATH}', '{"size": 12}'),
        ('walkthrough-assets', '${EDIT_ADMIN_PATH}', '{"size": 11}');
    `);

    await becomeAuthenticated(database, MEMBER);
    await expect(
      database.query(
        transcriptEditSql({
          actorId: MEMBER,
          storagePath: EDIT_MEMBER_PATH,
          text: "Member edit",
        }),
      ),
    ).rejects.toThrow("permission denied");

    await becomeServiceRole(database);
    const attempts = await Promise.allSettled([
      database.query<{ revision: number; storage_path: string }>(
        transcriptEditSql({
          actorId: MEMBER,
          storagePath: EDIT_MEMBER_PATH,
          text: "Member edit",
        }),
      ),
      database.query<{ revision: number; storage_path: string }>(
        transcriptEditSql({
          actorId: ADMIN,
          storagePath: EDIT_ADMIN_PATH,
          text: "Admin edit",
        }),
      ),
    ]);
    const succeeded = attempts.filter(
      (attempt) => attempt.status === "fulfilled",
    );
    const conflicted = attempts.filter(
      (attempt): attempt is PromiseRejectedResult => attempt.status === "rejected",
    );
    expect(succeeded).toHaveLength(1);
    expect(conflicted).toHaveLength(1);
    expect(String(conflicted[0]?.reason)).toContain("revision conflict");
    const winningPath = succeeded[0]?.value.rows[0]?.storage_path;
    expect([EDIT_MEMBER_PATH, EDIT_ADMIN_PATH]).toContain(winningPath);

    const state = await one<{
      revision: number;
      storage_path: string;
      cue_count: number;
      cue_text: string;
      insight_stale: boolean;
    }>(
      database,
      `select t.revision, t.storage_path,
        (select count(*)::integer from public.transcript_cues cue
         where cue.transcript_id = t.id and cue.deleted_at is null) cue_count,
        (select cue.text from public.transcript_cues cue
         where cue.transcript_id = t.id and cue.deleted_at is null
         order by cue.cue_index limit 1) cue_text,
        (select not insight.is_current and insight.stale_at is not null
         from public.transcript_insights insight
         where insight.id = '${EDIT_INSIGHT}') insight_stale
       from public.transcripts t where t.id = '${EDIT_TRANSCRIPT}'`,
    );
    expect(state).toEqual({
      revision: 4,
      storage_path: winningPath,
      cue_count: 1,
      cue_text:
        winningPath === EDIT_MEMBER_PATH ? "Member edit" : "Admin edit",
      insight_stale: true,
    });
  });

  it("rolls back every transcript edit write when cue insertion fails", async () => {
    const database = await deployedDatabase();
    await database.exec(`
      create function public.reject_forced_transcript_cue()
      returns trigger language plpgsql as $$
      begin
        if new.text = 'Fail late' then
          raise exception 'forced late cue failure';
        end if;
        return new;
      end;
      $$;
      create trigger reject_forced_transcript_cue
        before insert on public.transcript_cues
        for each row execute function public.reject_forced_transcript_cue();
    `);
    await becomeServiceRole(database);
    await database.exec(`
      insert into public.audio_recordings(
        id, owner_id, organization_id, walkthrough_id, client_id,
        storage_path, started_at, ended_at, updated_at
      ) values (
        '${EDIT_RECORDING}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
        '${EDIT_RECORDING}',
        '${MEMBER}/walkthroughs/${ORG_WALKTHROUGH}/recordings/${EDIT_RECORDING}.webm',
        now() - interval '1 minute', now(), now()
      );
      insert into public.transcripts(
        id, owner_id, organization_id, walkthrough_id, recording_id, kind,
        storage_path, revision, is_current, updated_at
      ) values (
        '${EDIT_TRANSCRIPT}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
        '${EDIT_RECORDING}', 'cleaned', '${EDIT_OLD_PATH}', 3, true, now()
      );
      insert into public.transcript_cues(
        owner_id, organization_id, walkthrough_id, recording_id,
        transcript_id, cue_index, start_ms, end_ms, text
      ) values (
        '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}', '${EDIT_RECORDING}',
        '${EDIT_TRANSCRIPT}', 0, 0, 1000, 'Original'
      );
      insert into public.transcript_insights(
        id, owner_id, organization_id, walkthrough_id, recording_id,
        transcript_id, source_transcript_id, source_transcript_revision
      ) values (
        '${EDIT_INSIGHT}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
        '${EDIT_RECORDING}', '${EDIT_TRANSCRIPT}', '${EDIT_TRANSCRIPT}', 3
      );
      insert into storage.objects(bucket_id, name, metadata) values
        ('walkthrough-assets', '${EDIT_OLD_PATH}', '{"size": 8}'),
        ('walkthrough-assets', '${EDIT_MEMBER_PATH}', '{"size": 12}');
    `);

    await expect(
      database.query(
        transcriptEditSql({
          actorId: MEMBER,
          storagePath: EDIT_MEMBER_PATH,
          text: "Fail late",
        }),
      ),
    ).rejects.toThrow("forced late cue failure");

    const state = await one<{
      revision: number;
      storage_path: string;
      cue_count: number;
      cue_text: string;
      insight_current: boolean;
    }>(
      database,
      `select t.revision, t.storage_path,
        (select count(*)::integer from public.transcript_cues cue
         where cue.transcript_id = t.id and cue.deleted_at is null) cue_count,
        (select cue.text from public.transcript_cues cue
         where cue.transcript_id = t.id and cue.deleted_at is null
         order by cue.cue_index limit 1) cue_text,
        (select insight.is_current and insight.stale_at is null
         from public.transcript_insights insight
         where insight.id = '${EDIT_INSIGHT}') insight_current
       from public.transcripts t where t.id = '${EDIT_TRANSCRIPT}'`,
    );
    expect(state).toEqual({
      revision: 3,
      storage_path: EDIT_OLD_PATH,
      cue_count: 1,
      cue_text: "Original",
      insight_current: true,
    });
  });

  it("atomically upserts one live note per node or walkthrough", async () => {
    const database = await deployedDatabase();
    const repaired = await one<{
      node_index: boolean;
      walkthrough_index: boolean;
      node_live: number;
      walkthrough_live: number;
      node_text: string;
      walkthrough_text: string;
    }>(
      database,
      `select
        to_regclass('public.notes_one_active_node_idx') is not null node_index,
        to_regclass('public.notes_one_active_walkthrough_idx') is not null
          walkthrough_index,
        (select count(*)::integer from public.notes
         where node_id = '${LEGACY_NOTE_NODE}' and deleted_at is null) node_live,
        (select count(*)::integer from public.notes
         where walkthrough_id = '${ORG_WALKTHROUGH}' and node_id is null
           and floor_id is null and deleted_at is null) walkthrough_live,
        (select text from public.notes where node_id = '${LEGACY_NOTE_NODE}'
           and deleted_at is null) node_text,
        (select text from public.notes
         where walkthrough_id = '${ORG_WALKTHROUGH}' and node_id is null
           and floor_id is null and deleted_at is null) walkthrough_text`,
    );
    expect(repaired).toEqual({
      node_index: true,
      walkthrough_index: true,
      node_live: 1,
      walkthrough_live: 1,
      node_text: "new node note",
      walkthrough_text: "new walkthrough note",
    });

    await becomeAuthenticated(database, MEMBER);
    await expect(
      database.query(
        noteUpsertSql({
          actorId: MEMBER,
          nodeId: RACE_NOTE_NODE,
          text: "interactive denied",
          clientId: "interactive",
        }),
      ),
    ).rejects.toThrow("permission denied");

    await becomeServiceRole(database);
    const raced = await Promise.allSettled([
      database.query(
        noteUpsertSql({
          actorId: MEMBER,
          nodeId: RACE_NOTE_NODE,
          text: "member raced",
          clientId: "member-race",
        }),
      ),
      database.query(
        noteUpsertSql({
          actorId: ADMIN,
          nodeId: RACE_NOTE_NODE,
          text: "admin raced",
          clientId: "admin-race",
        }),
      ),
    ]);
    expect(raced.every((attempt) => attempt.status === "fulfilled")).toBe(true);
    const raceState = await one<{
      active_count: number;
      owner_id: string;
      text: string;
    }>(
      database,
      `select count(*)::integer active_count, min(owner_id::text) owner_id,
         min(text) text
       from public.notes
       where node_id = '${RACE_NOTE_NODE}' and deleted_at is null`,
    );
    expect(raceState.active_count).toBe(1);
    expect([MEMBER, ADMIN]).toContain(raceState.owner_id);
    expect(["member raced", "admin raced"]).toContain(raceState.text);

    const nextActor = raceState.owner_id === MEMBER ? ADMIN : MEMBER;
    await database.query(
      noteUpsertSql({
        actorId: nextActor,
        nodeId: RACE_NOTE_NODE,
        text: "shared actor update",
        clientId: "shared-update",
      }),
    );
    const sharedState = await one<{
      owner_id: string;
      text: string;
      active_count: number;
    }>(
      database,
      `select min(owner_id::text) owner_id, min(text) text,
         count(*)::integer active_count
       from public.notes
       where node_id = '${RACE_NOTE_NODE}' and deleted_at is null`,
    );
    expect(sharedState).toEqual({
      owner_id: raceState.owner_id,
      text: "shared actor update",
      active_count: 1,
    });

    await database.exec(`
      update public.notes set deleted_at = now()
      where node_id = '${RACE_NOTE_NODE}' and deleted_at is null;
    `);
    await database.query(
      noteUpsertSql({
        actorId: COLLABORATOR,
        nodeId: RACE_NOTE_NODE,
        text: "after soft delete",
        clientId: "after-delete",
      }),
    );
    const softDeleteState = await one<{
      total_count: number;
      active_count: number;
      active_owner: string;
    }>(
      database,
      `select count(*)::integer total_count,
        count(*) filter (where deleted_at is null)::integer active_count,
        min(owner_id::text) filter (where deleted_at is null) active_owner
       from public.notes where node_id = '${RACE_NOTE_NODE}'`,
    );
    expect(softDeleteState).toEqual({
      total_count: 2,
      active_count: 1,
      active_owner: COLLABORATOR,
    });

    await database.exec(`
      update public.notes set deleted_at = now()
      where node_id = '${RACE_NOTE_NODE}' and deleted_at is null;
      update public.nodes set deleted_at = now()
      where id = '${RACE_NOTE_NODE}';
    `);
    await expect(
      database.query(
        noteUpsertSql({
          actorId: MEMBER,
          nodeId: RACE_NOTE_NODE,
          text: "deleted target rejected",
          clientId: "deleted-target",
        }),
      ),
    ).rejects.toThrow("note target is unavailable");
    const deletedTargetState = await one<{ active_count: number }>(
      database,
      `select count(*) filter (where deleted_at is null)::integer active_count
       from public.notes where node_id = '${RACE_NOTE_NODE}'`,
    );
    expect(deletedTargetState.active_count).toBe(0);

    await database.query(
      noteUpsertSql({
        actorId: ADMIN,
        nodeId: null,
        text: "walkthrough shared update",
        clientId: "walkthrough-update",
      }),
    );
    const walkthroughState = await one<{
      active_count: number;
      owner_id: string;
      text: string;
    }>(
      database,
      `select count(*)::integer active_count, min(owner_id::text) owner_id,
        min(text) text
       from public.notes where walkthrough_id = '${ORG_WALKTHROUGH}'
         and node_id is null and floor_id is null and deleted_at is null`,
    );
    expect(walkthroughState).toEqual({
      active_count: 1,
      owner_id: MEMBER,
      text: "walkthrough shared update",
    });
  });

  it("publishes AI outputs atomically against current access and source", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);
    await database.exec(`
      insert into public.audio_recordings(
        id, owner_id, organization_id, walkthrough_id, client_id,
        storage_path, duration_ms, started_at, ended_at, updated_at
      ) values (
        '${AI_RECORDING}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
        '${AI_RECORDING}',
        '${MEMBER}/walkthroughs/${ORG_WALKTHROUGH}/recordings/${AI_RECORDING}.webm',
        30000, '${SOURCE_UPDATED_AT}'::timestamptz - interval '30 seconds',
        '${SOURCE_UPDATED_AT}', '${SOURCE_UPDATED_AT}'
      );
      insert into public.ai_jobs(
        id, owner_id, organization_id, walkthrough_id, surface, status,
        source_table, source_id, source_hash, source_updated_at
      ) values (
        '${TRANSCRIPTION_JOB_ONE}', '${MEMBER}', '${ORG}',
        '${ORG_WALKTHROUGH}', 'transcription', 'running',
        'audio_recordings', '${AI_RECORDING}', 'recording-hash',
        '${SOURCE_UPDATED_AT}'
      );
      insert into public.ai_job_attempts(
        id, job_id, owner_id, organization_id, walkthrough_id, surface, status
      ) values (
        '${TRANSCRIPTION_ATTEMPT_ONE}', '${TRANSCRIPTION_JOB_ONE}',
        '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}', 'transcription', 'running'
      );
    `);

    await becomeAuthenticated(database, MEMBER);
    await expect(
      database.query(
        transcriptionPublicationSql({
          jobId: TRANSCRIPTION_JOB_ONE,
          attemptId: TRANSCRIPTION_ATTEMPT_ONE,
          actorId: MEMBER,
          rawId: RAW_TRANSCRIPT_ONE,
          cleanedId: CLEAN_TRANSCRIPT_ONE,
        }),
      ),
    ).rejects.toThrow("permission denied");

    await becomeServiceRole(database);
    await database.exec(`
      update public.organization_members
      set status = 'removed', removed_at = now()
      where organization_id = '${ORG}' and user_id = '${MEMBER}';
    `);
    await expect(
      database.query(
        transcriptionPublicationSql({
          jobId: TRANSCRIPTION_JOB_ONE,
          attemptId: TRANSCRIPTION_ATTEMPT_ONE,
          actorId: MEMBER,
          rawId: RAW_TRANSCRIPT_ONE,
          cleanedId: CLEAN_TRANSCRIPT_ONE,
        }),
      ),
    ).rejects.toThrow("AI output publication authorization failed");
    await database.exec(`
      update public.organization_members
      set status = 'active', removed_at = null
      where organization_id = '${ORG}' and user_id = '${MEMBER}';
      update public.audio_recordings
      set updated_at = '${SOURCE_UPDATED_AT}'::timestamptz + interval '1 second'
      where id = '${AI_RECORDING}';
    `);
    await expect(
      database.query(
        transcriptionPublicationSql({
          jobId: TRANSCRIPTION_JOB_ONE,
          attemptId: TRANSCRIPTION_ATTEMPT_ONE,
          actorId: MEMBER,
          rawId: RAW_TRANSCRIPT_ONE,
          cleanedId: CLEAN_TRANSCRIPT_ONE,
        }),
      ),
    ).rejects.toThrow("source changed during generation");

    await database.exec(`
      update public.audio_recordings set updated_at = '${SOURCE_UPDATED_AT}'
      where id = '${AI_RECORDING}';
    `);
    const firstPublication = await one<{ published: boolean }>(
      database,
      transcriptionPublicationSql({
        jobId: TRANSCRIPTION_JOB_ONE,
        attemptId: TRANSCRIPTION_ATTEMPT_ONE,
        actorId: MEMBER,
        rawId: RAW_TRANSCRIPT_ONE,
        cleanedId: CLEAN_TRANSCRIPT_ONE,
      }),
    );
    expect(firstPublication.published).toBe(true);

    await database.exec(`
      insert into public.ai_jobs(
        id, owner_id, organization_id, walkthrough_id, surface, status,
        source_table, source_id, source_hash, source_updated_at
      ) values (
        '${TRANSCRIPTION_JOB_TWO}', '${ADMIN}', '${ORG}',
        '${ORG_WALKTHROUGH}', 'transcription', 'running',
        'audio_recordings', '${AI_RECORDING}', 'recording-hash',
        '${SOURCE_UPDATED_AT}'
      );
      insert into public.ai_job_attempts(
        id, job_id, owner_id, organization_id, walkthrough_id, surface, status
      ) values (
        '${TRANSCRIPTION_ATTEMPT_TWO}', '${TRANSCRIPTION_JOB_TWO}', '${ADMIN}',
        '${ORG}', '${ORG_WALKTHROUGH}', 'transcription', 'running'
      );
    `);
    await one<{ published: boolean }>(
      database,
      transcriptionPublicationSql({
        jobId: TRANSCRIPTION_JOB_TWO,
        attemptId: TRANSCRIPTION_ATTEMPT_TWO,
        actorId: ADMIN,
        rawId: RAW_TRANSCRIPT_TWO,
        cleanedId: CLEAN_TRANSCRIPT_TWO,
      }),
    );
    const transcriptState = await one<{
      current_count: number;
      prior_superseded_count: number;
      live_cue_count: number;
      current_owned_by_admin: boolean;
    }>(
      database,
      `select
        (select count(*)::integer from public.transcripts
         where recording_id = '${AI_RECORDING}' and deleted_at is null
           and is_current) current_count,
        (select count(*)::integer from public.transcripts
         where id in ('${RAW_TRANSCRIPT_ONE}', '${CLEAN_TRANSCRIPT_ONE}')
           and deleted_at is not null and not is_current) prior_superseded_count,
        (select count(*)::integer from public.transcript_cues
         where recording_id = '${AI_RECORDING}' and deleted_at is null)
           live_cue_count,
        (select bool_and(owner_id = '${ADMIN}') from public.transcripts
         where recording_id = '${AI_RECORDING}' and deleted_at is null
           and is_current) current_owned_by_admin`,
    );
    expect(transcriptState).toEqual({
      current_count: 2,
      prior_superseded_count: 2,
      live_cue_count: 2,
      current_owned_by_admin: true,
    });

    await database.exec(`
      insert into public.ai_jobs(
        id, owner_id, organization_id, walkthrough_id, surface, status,
        source_table, source_id, source_hash, source_revision
      ) values
        (
          '${MEETING_JOB_ONE}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
          'meeting_notes', 'running', 'transcripts', '${CLEAN_TRANSCRIPT_TWO}',
          'meeting-source', '1'
        ),
        (
          '${MEETING_JOB_TWO}', '${ADMIN}', '${ORG}', '${ORG_WALKTHROUGH}',
          'meeting_notes', 'running', 'transcripts', '${CLEAN_TRANSCRIPT_TWO}',
          'meeting-source', '1'
        ),
        (
          '${MEETING_JOB_THREE}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
          'meeting_notes', 'running', 'transcripts', '${CLEAN_TRANSCRIPT_TWO}',
          'meeting-source', '1'
        );
      insert into public.ai_job_attempts(
        id, job_id, owner_id, organization_id, walkthrough_id, surface, status
      ) values
        (
          '${MEETING_ATTEMPT_ONE}', '${MEETING_JOB_ONE}', '${MEMBER}', '${ORG}',
          '${ORG_WALKTHROUGH}', 'meeting_notes', 'running'
        ),
        (
          '${MEETING_ATTEMPT_TWO}', '${MEETING_JOB_TWO}', '${ADMIN}', '${ORG}',
          '${ORG_WALKTHROUGH}', 'meeting_notes', 'running'
        ),
        (
          '${MEETING_ATTEMPT_THREE}', '${MEETING_JOB_THREE}', '${MEMBER}',
          '${ORG}', '${ORG_WALKTHROUGH}', 'meeting_notes', 'running'
        );
    `);
    await one<{ published: boolean }>(
      database,
      meetingPublicationSql({
        jobId: MEETING_JOB_ONE,
        attemptId: MEETING_ATTEMPT_ONE,
        actorId: MEMBER,
        insightId: INSIGHT_ONE,
        actionId: ACTION_ONE,
      }),
    );
    await one<{ published: boolean }>(
      database,
      meetingPublicationSql({
        jobId: MEETING_JOB_TWO,
        attemptId: MEETING_ATTEMPT_TWO,
        actorId: ADMIN,
        insightId: INSIGHT_TWO,
        actionId: ACTION_TWO,
      }),
    );
    const meetingState = await one<{
      current_insight_count: number;
      prior_superseded: boolean;
      live_action_count: number;
      prior_action_deleted: boolean;
    }>(
      database,
      `select
        (select count(*)::integer from public.transcript_insights
         where source_transcript_id = '${CLEAN_TRANSCRIPT_TWO}'
           and deleted_at is null and is_current and superseded_at is null)
           current_insight_count,
        (select not is_current and superseded_at is not null
         from public.transcript_insights where id = '${INSIGHT_ONE}')
           prior_superseded,
        (select count(*)::integer from public.action_items
         where transcript_id = '${CLEAN_TRANSCRIPT_TWO}' and deleted_at is null)
           live_action_count,
        (select deleted_at is not null from public.action_items
         where id = '${ACTION_ONE}') prior_action_deleted`,
    );
    expect(meetingState).toEqual({
      current_insight_count: 1,
      prior_superseded: true,
      live_action_count: 1,
      prior_action_deleted: true,
    });

    await database.exec(`
      update public.organization_members
      set status = 'removed', removed_at = now()
      where organization_id = '${ORG}' and user_id = '${MEMBER}';
    `);
    await expect(
      database.query(
        meetingPublicationSql({
          jobId: MEETING_JOB_THREE,
          attemptId: MEETING_ATTEMPT_THREE,
          actorId: MEMBER,
          insightId: INSIGHT_THREE,
          actionId: ACTION_THREE,
        }),
      ),
    ).rejects.toThrow("AI output publication authorization failed");
    const stillCurrent = await one<{ id: string }>(
      database,
      `select id from public.transcript_insights
       where source_transcript_id = '${CLEAN_TRANSCRIPT_TWO}'
         and deleted_at is null and is_current and superseded_at is null`,
    );
    expect(stillCurrent.id).toBe(INSIGHT_TWO);
  });
});

async function createDatabase() {
  const database = preparedDatabase ?? new PGlite();
  if (!preparedDatabase) databases.push(database);
  preparedDatabase = undefined;
  await database.exec(baselineSql);
  await database.exec(authorizationBaselineSql);
  await database.exec(`
    alter table public.notes
      add column floor_id uuid,
      add column node_id uuid,
      add column client_id text not null default 'legacy-client',
      add column version integer not null default 1,
      add column input_kind text not null default 'typed',
      add column text text,
      add column created_at timestamptz not null default now(),
      add column updated_at timestamptz not null default now(),
      add column created_during_recording_id uuid;
  `);
  await database.exec(seedSql());
  return database;
}

async function authorizedDatabase() {
  const database = await createDatabase();
  await database.exec(expandSql);
  await database.exec(`
    update private.audio_upload_rollout_config
    set ledger_backfilled_at = now() - interval '29 hours'
    where singleton;
    delete from private.audio_upload_rollout_metrics;
  `);
  await database.exec(contractSql);
  await database.exec(`
    insert into storage.objects(bucket_id, name, metadata, created_at)
    values
      ('walkthrough-assets', '${MEDIA_PATH}', '{"size": 64}', now()),
      ('walkthrough-assets', '${LEGACY_MEDIA_PATH}', '{"size": 64}',
       now() - interval '2 days'),
      ('walkthrough-assets', '${ORPHANED_MEDIA_PATH}', '{"size": 64}',
       now() - interval '2 days');
  `);
  await database.exec(authorizationSql);
  return database;
}

async function deployedDatabase() {
  const database = await authorizedDatabase();
  await database.exec(performanceSql);
  return database;
}

async function becomeAuthenticated(
  database: PGlite,
  actorId: string,
  email = "",
) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);
    select set_config('request.jwt.claim.email', '${email}', false);
    set session authorization authenticated;
  `);
}

async function becomeServiceRole(database: PGlite) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.role', 'service_role', false);
    set session authorization service_role;
  `);
}

async function becomeAnon(database: PGlite) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '', false);
    select set_config('request.jwt.claim.role', 'anon', false);
    select set_config('request.jwt.claim.email', '', false);
    set session authorization anon;
  `);
}

async function one<T extends Record<string, unknown>>(
  database: PGlite,
  statement: string,
) {
  const result = await database.query<T>(statement);
  expect(result.rows).toHaveLength(1);
  return result.rows[0]!;
}

function transcriptionPublicationSql(input: {
  jobId: string;
  attemptId: string;
  actorId: string;
  rawId: string;
  cleanedId: string;
}) {
  const rawPath = `${input.actorId}/walkthroughs/${ORG_WALKTHROUGH}/transcripts/${AI_RECORDING}/${input.jobId}/${input.rawId}-raw.txt`;
  const cleanedPath = `${input.actorId}/walkthroughs/${ORG_WALKTHROUGH}/transcripts/${AI_RECORDING}/${input.jobId}/${input.cleanedId}-cleaned.txt`;
  const cues = JSON.stringify([
    {
      transcriptId: input.rawId,
      cueIndex: 0,
      startMs: 0,
      endMs: 1000,
      text: "Raw transcript",
    },
    {
      transcriptId: input.cleanedId,
      cueIndex: 0,
      startMs: 0,
      endMs: 1000,
      text: "Cleaned transcript",
    },
  ]).replaceAll("'", "''");
  return `select public.publish_transcription_job_outputs(
    '${input.jobId}', '${input.attemptId}', '${input.actorId}',
    '${ORG_WALKTHROUGH}', '${AI_RECORDING}', '${input.rawId}',
    '${input.cleanedId}', '${rawPath}', '${cleanedPath}', 'offline',
    'whisper-local', 'offline', '${cues}'::jsonb
  ) published`;
}

function meetingPublicationSql(input: {
  jobId: string;
  attemptId: string;
  actorId: string;
  insightId: string;
  actionId: string;
}) {
  const actionItems = JSON.stringify([
    { id: input.actionId, title: "Confirm access", status: "open" },
  ]).replaceAll("'", "''");
  return `select public.publish_meeting_notes_job_outputs(
    '${input.jobId}', '${input.attemptId}', '${input.actorId}',
    '${ORG_WALKTHROUGH}', '${AI_RECORDING}', '${CLEAN_TRANSCRIPT_TWO}',
    '${input.insightId}', 'fallback', null, 'Meeting summary', '[]'::jsonb,
    '[]'::jsonb, '[]'::jsonb, '{"type":"doc","content":[]}'::jsonb,
    '{}'::jsonb, 'meeting-source', 1, 'offline', '${actionItems}'::jsonb
  ) published`;
}

function transcriptEditSql(input: {
  actorId: string;
  storagePath: string;
  text: string;
}) {
  const cues = JSON.stringify([
    { cueIndex: 0, startMs: 0, endMs: 1000, text: input.text },
  ]).replaceAll("'", "''");
  return `select * from public.commit_transcript_cue_edit(
    '${input.actorId}', '${ORG_WALKTHROUGH}', '${EDIT_TRANSCRIPT}', 3,
    '${input.storagePath}', '${cues}'::jsonb
  )`;
}

function noteUpsertSql(input: {
  actorId: string;
  nodeId: string | null;
  text: string;
  clientId: string;
}) {
  return `select * from public.upsert_walkthrough_note_content(
    '${input.actorId}', '${ORG_WALKTHROUGH}',
    ${input.nodeId ? `'${input.nodeId}'` : "null"},
    '${input.text.replaceAll("'", "''")}', 'typed', null,
    '${input.clientId.replaceAll("'", "''")}'
  )`;
}

function seedSql() {
  return `
    insert into public.organizations(id, created_by)
    values ('${ORG}', '${ORG_OWNER}');
    insert into public.organization_members(
      organization_id, user_id, role, status, joined_at, removed_at
    ) values
      ('${ORG}', '${ORG_OWNER}', 'owner', 'active', now(), null),
      ('${ORG}', '${ADMIN}', 'admin', 'active', now(), null),
      ('${ORG}', '${MEMBER}', 'member', 'active', now(), null),
      ('${ORG}', '${COLLABORATOR}', 'member', 'active', now(), null),
      ('${ORG}', '${REMOVED_CREATOR}', 'member', 'removed',
       now() - interval '10 days', now() - interval '1 day');
    insert into public.walkthroughs(
      id, owner_id, organization_id, client_id, name, deleted_at
    ) values
      ('${ORG_WALKTHROUGH}', '${REMOVED_CREATOR}', '${ORG}',
       '${ORG_WALKTHROUGH}', 'Organization', null),
      ('${PERSONAL_WALKTHROUGH}', '${PERSONAL_OWNER}', null,
       '${PERSONAL_WALKTHROUGH}', 'Personal', null),
      ('${DELETED_WALKTHROUGH}', '${PERSONAL_OWNER}', null,
       '${DELETED_WALKTHROUGH}', 'Deleted', now()),
      ('${PENDING_WALKTHROUGH}', '${MEMBER}', '${ORG}',
       '${PENDING_WALKTHROUGH}', 'Pending upload', null),
      ('${FINALIZED_WALKTHROUGH}', '${MEMBER}', '${ORG}',
       '${FINALIZED_WALKTHROUGH}', 'Finalized upload', null);
    insert into public.floors(
      id, owner_id, organization_id, walkthrough_id, active_asset_id
    ) values
      ('${PENDING_FLOOR}', '${MEMBER}', '${ORG}', '${PENDING_WALKTHROUGH}', null),
      ('${FINALIZED_FLOOR}', '${MEMBER}', '${ORG}', '${FINALIZED_WALKTHROUGH}',
       '${FINALIZED_ASSET}');
    insert into public.floor_assets(
      id, owner_id, organization_id, walkthrough_id, floor_id, kind,
      storage_path
    ) values
      ('${PENDING_ASSET}', '${MEMBER}', '${ORG}', '${PENDING_WALKTHROUGH}',
       '${PENDING_FLOOR}', 'source', '${PENDING_PATH}'),
      ('${FINALIZED_ASSET}', '${MEMBER}', '${ORG}', '${FINALIZED_WALKTHROUGH}',
       '${FINALIZED_FLOOR}', 'source',
       '${MEMBER}/walkthroughs/${FINALIZED_WALKTHROUGH}/source/${FINALIZED_ASSET}.pdf');
    insert into public.media_assets(
      id, owner_id, organization_id, walkthrough_id, storage_path
    ) values
      ('${MEDIA}', '${ORG_OWNER}', '${ORG}', '${ORG_WALKTHROUGH}',
       '${MEDIA_PATH}'),
      ('${LEGACY_MEDIA}', '${REMOVED_CREATOR}', '${ORG}',
       '${ORG_WALKTHROUGH}', '${LEGACY_MEDIA_PATH}'),
      ('${ORPHANED_MEDIA}', '${REMOVED_CREATOR}', '${ORG}',
       '${ORG_WALKTHROUGH}', '${ORPHANED_MEDIA_PATH}');
    insert into public.node_types(
      id, owner_id, organization_id, walkthrough_id
    ) values (
      '${NODE_TYPE}', '${ORG_OWNER}', '${ORG}', '${ORG_WALKTHROUGH}'
    );
    insert into public.nodes(id, owner_id, organization_id, walkthrough_id)
    values
      ('${LEGACY_NOTE_NODE}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}'),
      ('${RACE_NOTE_NODE}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}');
    insert into public.notes(
      id, owner_id, organization_id, walkthrough_id, floor_id, node_id,
      client_id, input_kind, text, created_at, updated_at
    ) values
      ('${LEGACY_NODE_NOTE_OLD}', '${ADMIN}', '${ORG}', '${ORG_WALKTHROUGH}',
       null, '${LEGACY_NOTE_NODE}', 'legacy-node-old', 'typed',
       'old node note', now() - interval '2 hours', now() - interval '2 hours'),
      ('${LEGACY_NODE_NOTE_NEW}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
       null, '${LEGACY_NOTE_NODE}', 'legacy-node-new', 'typed',
       'new node note', now() - interval '1 hour', now() - interval '1 hour'),
      ('${LEGACY_WALK_NOTE_OLD}', '${ADMIN}', '${ORG}', '${ORG_WALKTHROUGH}',
       null, null, 'legacy-walk-old', 'typed', 'old walkthrough note',
       now() - interval '2 hours', now() - interval '2 hours'),
      ('${LEGACY_WALK_NOTE_NEW}', '${MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
       null, null, 'legacy-walk-new', 'typed', 'new walkthrough note',
       now() - interval '1 hour', now() - interval '1 hour');
  `;
}
