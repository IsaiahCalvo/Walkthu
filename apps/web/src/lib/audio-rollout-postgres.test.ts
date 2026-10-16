import { afterEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const baselineSql = readFileSync(
  join(repoRoot, "apps/web/src/test/audio-rollout-postgres-baseline.sql"),
  "utf8",
);
const expandSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260712022000_audio_upload_quota_reservations.sql",
  ),
  "utf8",
);
const contractSql = readFileSync(
  join(
    repoRoot,
    "supabase/contract/20260712023000_server_validated_audio_finalization.sql",
  ),
  "utf8",
);
const rollbackSqlPath = join(
  repoRoot,
  "supabase/contract/20260712024000_rollback_server_validated_audio_finalization.sql",
);

const OWNER = "11111111-1111-4111-8111-111111111111";
const FORMER_MEMBER = "22222222-2222-4222-8222-222222222222";
const ATTACKER = "33333333-3333-4333-8333-333333333333";
const PERSONAL_WALKTHROUGH = "44444444-4444-4444-8444-444444444444";
const ORG_WALKTHROUGH = "55555555-5555-4555-8555-555555555555";
const VICTIM_WALKTHROUGH = "66666666-6666-4666-8666-666666666666";
const PERSONAL_RECORDING = "77777777-7777-4777-8777-777777777777";
const ORG_RECORDING = "88888888-8888-4888-8888-888888888888";
const ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

// Fresh WASM PostgreSQL instances and full migrations can exceed Vitest's 5s
// default in cloud workers; retain the SQL assertions with a bounded DB budget.
vi.setConfig({ testTimeout: 15_000 });

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-321 executable PostgreSQL 17 rollout contract", () => {
  it("wraps top-level table locks in one explicit migration transaction", () => {
    const executableLines = expandSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("--"));
    const firstLockLine = executableLines.findIndex((line) =>
      /^lock table\b/i.test(line),
    );

    expect(firstLockLine).toBeGreaterThan(0);
    expect(executableLines[0]?.toLowerCase()).toBe("begin;");
    expect(executableLines.at(-1)?.toLowerCase()).toBe("commit;");
    expect(
      executableLines.filter((line) => /^begin\s*;$/i.test(line)),
    ).toHaveLength(1);
    expect(
      executableLines.filter((line) => /^(commit|rollback)\s*;$/i.test(line)),
    ).toEqual(["commit;"]);
  });

  it("executes the complete expand migration and preserves legacy client mutations", async () => {
    const db = await createDatabase({ seedBackfill: true });

    await expect(db.exec(expandSql)).resolves.toBeDefined();
    const version = await one<{ version: string }>(db, "select version()");
    expect(version.version).toContain("PostgreSQL 17");

    await becomeAuthenticated(db, OWNER);
    await expect(
      db.exec(`
        update public.audio_recordings
        set deleted_at = now()
        where id = '${PERSONAL_RECORDING}';
        update public.walkthroughs
        set deleted_at = now()
        where id = '${PERSONAL_WALKTHROUGH}';
        delete from storage.objects
        where bucket_id = 'walkthrough-assets'
          and name = '${personalRecordingPath()}';
      `),
    ).resolves.toBeDefined();
  });

  it("backfills exact counters without charging an organization for poisoned paths", async () => {
    const db = await createDatabase({ seedBackfill: true });
    await db.exec(expandSql);

    const ledgers = await db.query<{
      object_name: string;
      workspace_kind: string;
      workspace_id: string | null;
      attribution: string;
    }>(`
      select object_name, workspace_kind, workspace_id, attribution
      from public.walkthrough_storage_ledger
      order by object_name
    `);
    const byName = new Map(ledgers.rows.map((row) => [row.object_name, row]));

    expect(byName.get(personalRecordingPath())).toMatchObject({
      workspace_kind: "personal",
      workspace_id: OWNER,
    });
    expect(byName.get(formerMemberOrgPath())).toMatchObject({
      workspace_kind: "organization",
      workspace_id: ORG,
    });
    expect(byName.get(attackerVictimPath())).toMatchObject({
      workspace_kind: "unclassified",
    });
    expect(byName.get(exactRowMismatchPath())).toMatchObject({
      workspace_kind: "unclassified",
    });

    const livePoisonPath =
      `${ATTACKER}/walkthroughs/${VICTIM_WALKTHROUGH}/media/live-poison.jpg`;
    const postRemovalPath =
      `${FORMER_MEMBER}/walkthroughs/${VICTIM_WALKTHROUGH}/media/post-removal.jpg`;
    await db.exec(`
      insert into storage.objects(bucket_id, name, metadata) values
        ('walkthrough-assets', '${livePoisonPath}', '{"size": 500}'),
        ('walkthrough-assets', '${postRemovalPath}', '{"size": 600}');
    `);
    const liveClassifications = await db.query<{
      object_name: string;
      workspace_kind: string;
    }>(`
      select object_name, workspace_kind
      from public.walkthrough_storage_ledger
      where object_name in ('${livePoisonPath}', '${postRemovalPath}')
      order by object_name
    `);
    expect(liveClassifications.rows).toEqual([
      { object_name: livePoisonPath, workspace_kind: "unclassified" },
      { object_name: postRemovalPath, workspace_kind: "unclassified" },
    ].sort((left, right) => left.object_name.localeCompare(right.object_name)));

    const usage = await one<{ used_bytes: number }>(
      db,
      `select used_bytes::integer used_bytes
       from public.walkthrough_storage_workspace_usage
       where workspace_kind = 'organization' and workspace_id = '${ORG}'`,
    );
    expect(usage.used_bytes).toBe(200);
  });

  it("rejects every tombstoned recording object name before and after purge identity loss", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    const recordingId = "99999999-9999-4999-8999-999999999999";
    const path = `${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/recordings/${recordingId}.m4a`;

    await db.exec(`
      insert into public.audio_recording_deletion_tombstones(
        recording_id, owner_id, walkthrough_id, object_names, purge_after,
        status, completed_at
      ) values (
        '${recordingId}', '${OWNER}', '${PERSONAL_WALKTHROUGH}',
        array['${path}'], now() - interval '1 hour', 'completed', now()
      );
    `);

    await expect(
      db.exec(`
        insert into storage.objects(bucket_id, name, metadata)
        values ('walkthrough-assets', '${path}', '{"size": 64}');
      `),
    ).rejects.toThrow("deleted recording rejects new Storage bytes");
  });

  it("serializes quota reservations and finalization claims through executable functions", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    const first = "99999999-1111-4111-8111-111111111111";
    const second = "99999999-2222-4222-8222-222222222222";

    const firstReservation = await reserve(db, first, 104_857_600);
    const secondReservation = await reserve(db, second, 104_857_600);
    expect(firstReservation.outcome).toBe("reserved");
    expect(secondReservation.outcome).toBe("quota_exceeded");

    const firstClaim = await one<{ outcome: string; out_claim_id: string }>(
      db,
      `select outcome, out_claim_id
       from public.claim_audio_upload_reservation('${first}', '${OWNER}')`,
    );
    const secondClaim = await one<{ outcome: string }>(
      db,
      `select outcome
       from public.claim_audio_upload_reservation('${first}', '${OWNER}')`,
    );
    expect(firstClaim.outcome).toBe("claimed");
    expect(firstClaim.out_claim_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(secondClaim.outcome).toBe("busy");
  });

  it("atomically schedules, claims, and completes recording deletion and purge", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    const transcriptId = "99999999-4444-4444-8444-444444444444";
    await expect(
      db.exec(`
        insert into storage.objects(bucket_id, name, metadata)
        values (
          'walkthrough-assets', '${personalRecordingPath()}', '{"size": 128}'
        );
      `),
    ).resolves.toBeDefined();
    const usageAfterInsert = await one<{ object_count: number }>(
      db,
      `select object_count::integer object_count
       from public.walkthrough_storage_workspace_usage
       where workspace_kind = 'personal' and workspace_id = '${OWNER}'`,
    );
    expect(usageAfterInsert.object_count).toBe(1);
    await db.exec(`
      insert into public.audio_ranges(
        owner_id, walkthrough_id, recording_id
      ) values ('${OWNER}', '${PERSONAL_WALKTHROUGH}', '${PERSONAL_RECORDING}');
      insert into public.transcripts(
        id, owner_id, walkthrough_id, recording_id, storage_path
      ) values (
        '${transcriptId}', '${OWNER}', '${PERSONAL_WALKTHROUGH}',
        '${PERSONAL_RECORDING}', 'transcript.json'
      );
      insert into public.transcript_cues(
        owner_id, walkthrough_id, recording_id, transcript_id
      ) values (
        '${OWNER}', '${PERSONAL_WALKTHROUGH}', '${PERSONAL_RECORDING}',
        '${transcriptId}'
      );
      insert into public.transcript_insights(
        owner_id, walkthrough_id, recording_id, transcript_id
      ) values (
        '${OWNER}', '${PERSONAL_WALKTHROUGH}', '${PERSONAL_RECORDING}',
        '${transcriptId}'
      );
      insert into public.action_items(
        owner_id, walkthrough_id, transcript_id
      ) values ('${OWNER}', '${PERSONAL_WALKTHROUGH}', '${transcriptId}');
    `);
    await db.exec(`
      insert into public.audio_upload_reservations(
        recording_id, owner_id, walkthrough_id, storage_path, content_type,
        expected_size_bytes, reserved_bytes, plan, status, expires_at
      ) values (
        '${PERSONAL_RECORDING}', '${OWNER}', '${PERSONAL_WALKTHROUGH}',
        '${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/recording-uploads/${PERSONAL_RECORDING}.m4a',
        'audio/mp4', 128, 104857600, 'free', 'reserved', now() + interval '1 day'
      );
    `);

    const mismatchedParent = await one<{ scheduled: boolean }>(
      db,
      `select public.schedule_audio_recording_deletion_for_walkthrough(
        '${PERSONAL_RECORDING}', '${OWNER}', '${VICTIM_WALKTHROUGH}'
      ) scheduled`,
    );
    expect(mismatchedParent.scheduled).toBe(false);
    const scheduled = await one<{ scheduled: boolean }>(
      db,
      `select public.schedule_audio_recording_deletion_for_walkthrough(
        '${PERSONAL_RECORDING}', '${OWNER}', '${PERSONAL_WALKTHROUGH}'
      ) scheduled`,
    );
    expect(scheduled.scheduled).toBe(true);
    const state = await one<{
      recording_deleted: boolean;
      active_dependents: number;
      reservation_status: string;
      reserved_bytes: number;
      names: string[];
    }>(
      db,
      `select
        a.deleted_at is not null recording_deleted,
        (
          (select count(*) from public.audio_ranges where deleted_at is null)
          + (select count(*) from public.transcripts where deleted_at is null)
          + (select count(*) from public.transcript_cues where deleted_at is null)
          + (select count(*) from public.transcript_insights where deleted_at is null)
          + (select count(*) from public.action_items where deleted_at is null)
        )::integer active_dependents,
        r.status reservation_status,
        r.reserved_bytes::integer reserved_bytes,
        t.object_names names
      from public.audio_recordings a
      join public.audio_upload_reservations r on r.recording_id = a.id
      join public.audio_recording_deletion_tombstones t on t.recording_id = a.id
      where a.id = '${PERSONAL_RECORDING}'`,
    );
    expect(state).toMatchObject({
      recording_deleted: true,
      active_dependents: 0,
      reservation_status: "rejected",
      reserved_bytes: 0,
    });
    expect(state.names).toContain(personalRecordingPath());
    expect(state.names).toContain(
      `${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/recording-uploads/${PERSONAL_RECORDING}.webm`,
    );

    await db.exec(`
      update public.audio_recording_deletion_tombstones
      set purge_after = now() - interval '1 hour'
      where recording_id = '${PERSONAL_RECORDING}';
    `);
    const beforeContract = await db.query(
      "select * from public.claim_audio_recording_deletion_purges(10)",
    );
    expect(beforeContract.rows).toHaveLength(0);

    await db.exec(`
      update public.audio_upload_reservations
      set status = 'expired', expires_at = now() - interval '1 hour';
      update private.audio_upload_rollout_config
      set enforce_reservations = true,
          contract_enforced_at = now() - interval '29 hours'
      where singleton;
    `);
    const claim = await one<{ recording_id: string; purge_claim_id: string }>(
      db,
      "select recording_id, purge_claim_id from public.claim_audio_recording_deletion_purges(10)",
    );
    expect(claim.recording_id).toBe(PERSONAL_RECORDING);
    const duplicateClaim = await db.query(
      "select * from public.claim_audio_recording_deletion_purges(10)",
    );
    expect(duplicateClaim.rows).toHaveLength(0);

    const usageBeforeDelete = await one<{ object_count: number }>(
      db,
      `select object_count::integer object_count
       from public.walkthrough_storage_workspace_usage
       where workspace_kind = 'personal' and workspace_id = '${OWNER}'`,
    );
    expect(usageBeforeDelete.object_count).toBe(1);
    await expect(
      db.exec(`
        delete from storage.objects
        where bucket_id = 'walkthrough-assets'
          and name = '${personalRecordingPath()}';
      `),
    ).resolves.toBeDefined();
    const completed = await one<{ completed: boolean }>(
      db,
      `select public.complete_audio_recording_deletion_purge(
        '${PERSONAL_RECORDING}', '${claim.purge_claim_id}'
      ) completed`,
    );
    expect(completed.completed).toBe(true);
    const audit = await one<{ status: string; parent_exists: boolean }>(
      db,
      `select t.status,
        exists(select 1 from public.audio_recordings a where a.id = t.recording_id)
          parent_exists
       from public.audio_recording_deletion_tombstones t
       where t.recording_id = '${PERSONAL_RECORDING}'`,
    );
    expect(audit).toEqual({ status: "completed", parent_exists: false });
  });

  it("refuses contract enforcement for each incomplete deletion cleanup invariant", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    await prepareContractGrace(db);

    await db.exec(`
      insert into public.walkthrough_deletion_tombstones(
        walkthrough_id, owner_id, object_names, purge_after
      ) values (
        '${PERSONAL_WALKTHROUGH}', '${OWNER}', array[]::text[],
        now() + interval '1 day'
      );
    `);
    await expectContractFailure(db, contractSql,
      "walkthrough tombstones reference active walkthroughs",
    );
    await db.exec(`
      delete from public.walkthrough_deletion_tombstones
      where walkthrough_id = '${PERSONAL_WALKTHROUGH}';
    `);

    await db.exec(`
      update public.audio_recordings
      set deleted_at = now()
      where id = '${PERSONAL_RECORDING}';
    `);
    await expectContractFailure(db, contractSql,
      "soft-deleted recordings are missing durable tombstones",
    );

    await db.exec(`
      insert into public.audio_recording_deletion_tombstones(
        recording_id, owner_id, walkthrough_id, object_names, purge_after
      ) values (
        '${PERSONAL_RECORDING}', '${OWNER}', '${PERSONAL_WALKTHROUGH}',
        array['${personalRecordingPath()}'], now() + interval '1 day'
      );
      insert into public.audio_ranges(
        owner_id, walkthrough_id, recording_id, deleted_at
      ) values (
        '${OWNER}', '${PERSONAL_WALKTHROUGH}', '${PERSONAL_RECORDING}', null
      );
    `);
    await expectContractFailure(db, contractSql,
      "deleted recordings retain active dependent rows",
    );

    await db.exec(`
      update public.audio_ranges set deleted_at = now();
      insert into public.audio_upload_reservations(
        recording_id, owner_id, walkthrough_id, storage_path, content_type,
        expected_size_bytes, reserved_bytes, plan, status, expires_at
      ) values (
        '${PERSONAL_RECORDING}', '${OWNER}', '${PERSONAL_WALKTHROUGH}',
        '${personalRecordingPath()}', 'audio/mp4', 100, 100, 'free',
        'reserved', now() + interval '1 day'
      );
    `);
    await expectContractFailure(db, contractSql,
      "deleted recordings retain active upload reservations",
    );

    await db.exec(`
      update public.audio_upload_reservations
      set status = 'rejected', reserved_bytes = 0;
      update public.audio_recording_deletion_tombstones
      set object_names = array[]::text[];
    `);
    await expectContractFailure(db, contractSql,
      "deleted recording ledger names are missing from tombstones",
    );
  });

  it("detects classified tenant poison before contract enforcement", async () => {
    const db = await createDatabase({ seedBackfill: true });
    await db.exec(expandSql);
    await prepareContractGrace(db);
    await db.exec(`
      update public.walkthrough_storage_ledger
      set workspace_kind = 'organization', workspace_id = '${ORG}',
          owner_id = '${OWNER}', organization_id = '${ORG}',
          walkthrough_id = '${VICTIM_WALKTHROUGH}', attribution = 'exact_row'
      where object_name = '${attackerVictimPath()}';
      update public.walkthrough_storage_workspace_usage
      set used_bytes = used_bytes + 300, object_count = object_count + 1
      where workspace_kind = 'organization' and workspace_id = '${ORG}';
      delete from storage.objects
      where bucket_id = 'walkthrough-assets'
        and name = '${exactRowMismatchPath()}';
    `);

    await expectContractFailure(db, contractSql,
      "exact Storage references differ from ledger attribution",
    );
  });

  it("revalidates object-name resurrection against the new object creation time", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    const path = formerMemberOrgPath();

    await db.exec(`
      update public.organization_members
      set status = 'active', removed_at = null
      where organization_id = '${ORG}' and user_id = '${FORMER_MEMBER}';
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${path}', '{"size": 100}');
    `);
    expect(await one<{ workspace_kind: string }>(db, `
      select workspace_kind
      from public.walkthrough_storage_ledger
      where object_name = '${path}'
    `)).toEqual({ workspace_kind: "organization" });

    await db.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets' and name = '${path}';
      update public.organization_members
      set status = 'removed', removed_at = now() + interval '1 hour'
      where organization_id = '${ORG}' and user_id = '${FORMER_MEMBER}';
      insert into storage.objects(bucket_id, name, metadata, created_at)
      values (
        'walkthrough-assets', '${path}', '{"size": 200}',
        now() + interval '2 hours'
      );
    `);

    const ledger = await one<{
      workspace_kind: string;
      first_seen_after_removal: boolean;
    }>(db, `
      select l.workspace_kind,
        l.first_seen_at > m.removed_at first_seen_after_removal
      from public.walkthrough_storage_ledger l
      join public.organization_members m
        on m.organization_id = '${ORG}' and m.user_id = '${FORMER_MEMBER}'
      where l.object_name = '${path}'
    `);
    expect(ledger).toEqual({
      workspace_kind: "unclassified",
      first_seen_after_removal: true,
    });
    const organizationUsage = await one<{ used_bytes: number }>(db, `
      select coalesce(sum(used_bytes), 0)::integer used_bytes
      from public.walkthrough_storage_workspace_usage
      where workspace_kind = 'organization' and workspace_id = '${ORG}'
    `);
    expect(organizationUsage.used_bytes).toBe(0);

    await prepareContractGrace(db);
    await expectContractFailure(
      db,
      contractSql,
      "unclassified live Storage objects remain",
    );
  });

  it("does not let a removed organization creator bypass membership time", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    const path = `${OWNER}/walkthroughs/${ORG_WALKTHROUGH}/media/creator.jpg`;

    await db.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${path}', '{"size": 100}');
    `);
    expect(await one<{ workspace_kind: string }>(db, `
      select workspace_kind
      from public.walkthrough_storage_ledger
      where object_name = '${path}'
    `)).toEqual({ workspace_kind: "organization" });

    await db.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets' and name = '${path}';
      update public.organization_members
      set status = 'removed', removed_at = now() + interval '1 hour'
      where organization_id = '${ORG}' and user_id = '${OWNER}';
      insert into storage.objects(bucket_id, name, metadata, created_at)
      values (
        'walkthrough-assets', '${path}', '{"size": 200}',
        now() + interval '2 hours'
      );
    `);

    expect(await one<{ workspace_kind: string }>(db, `
      select workspace_kind
      from public.walkthrough_storage_ledger
      where object_name = '${path}'
    `)).toEqual({ workspace_kind: "unclassified" });
    await prepareContractGrace(db);
    await expectContractFailure(
      db,
      contractSql,
      "unclassified live Storage objects remain",
    );
  });

  it("reconciles exact references created after their Storage object", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    const path = `${OWNER}/templates/node-types/type-1/icon.png`;

    await db.exec(`
      insert into public.node_types(owner_id, organization_id, walkthrough_id)
      values ('${OWNER}', '${ORG}', null);
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${path}', '{"size": 321}');
    `);
    expect(await one<{ workspace_kind: string }>(db, `
      select workspace_kind
      from public.walkthrough_storage_ledger
      where object_name = '${path}'
    `)).toEqual({ workspace_kind: "personal" });

    await db.exec(`
      update public.node_types set icon_storage_path = '${path}';
    `);
    expect(await one<{
      workspace_kind: string;
      workspace_id: string;
      organization_bytes: number;
      personal_bytes: number;
    }>(db, `
      select l.workspace_kind, l.workspace_id,
        coalesce((select used_bytes::integer
          from public.walkthrough_storage_workspace_usage u
          where u.workspace_kind = 'organization' and u.workspace_id = '${ORG}'), 0)
          organization_bytes,
        coalesce((select used_bytes::integer
          from public.walkthrough_storage_workspace_usage u
          where u.workspace_kind = 'personal' and u.workspace_id = '${OWNER}'), 0)
          personal_bytes
      from public.walkthrough_storage_ledger l
      where l.object_name = '${path}'
    `)).toEqual({
      workspace_kind: "organization",
      workspace_id: ORG,
      organization_bytes: 321,
      personal_bytes: 0,
    });

    await prepareContractGrace(db);
    await expect(db.exec(contractSql)).resolves.toBeDefined();
  });

  it("rejects conflicting exact references without rejecting identical duplicates", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    const duplicatePath = `${OWNER}/shared/duplicate.jpg`;

    await db.exec(`
      insert into public.floor_assets(
        owner_id, organization_id, walkthrough_id, storage_path
      ) values (
        '${OWNER}', '${ORG}', '${ORG_WALKTHROUGH}', '${duplicatePath}'
      );
      insert into public.media_assets(
        owner_id, organization_id, walkthrough_id, storage_path
      ) values (
        '${OWNER}', '${ORG}', '${ORG_WALKTHROUGH}', '${duplicatePath}'
      );
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${duplicatePath}', '{"size": 100}');
    `);
    expect(await one<{
      workspace_kind: string;
      walkthrough_id: string;
    }>(db, `
      select workspace_kind, walkthrough_id
      from public.walkthrough_storage_ledger
      where object_name = '${duplicatePath}'
    `)).toEqual({
      workspace_kind: "organization",
      walkthrough_id: ORG_WALKTHROUGH,
    });

    const secondOrganization = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const secondWalkthrough = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const conflictPath = `${OWNER}/shared/cross-workspace.jpg`;
    await db.exec(`
      insert into public.organizations(id, created_by)
      values ('${secondOrganization}', '${OWNER}');
      insert into public.organization_members(
        organization_id, user_id, role, status, joined_at, created_at
      ) values (
        '${secondOrganization}', '${OWNER}', 'owner', 'active',
        now() - interval '1 year', now() - interval '1 year'
      );
      insert into public.walkthroughs(
        id, owner_id, organization_id, client_id, name
      ) values (
        '${secondWalkthrough}', '${OWNER}', '${secondOrganization}',
        '${secondWalkthrough}', 'Second organization'
      );
      insert into public.floor_assets(
        owner_id, organization_id, walkthrough_id, storage_path
      ) values (
        '${OWNER}', '${ORG}', '${ORG_WALKTHROUGH}', '${conflictPath}'
      );
      insert into public.media_assets(
        owner_id, organization_id, walkthrough_id, storage_path
      ) values (
        '${OWNER}', '${secondOrganization}', '${secondWalkthrough}',
        '${conflictPath}'
      );
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${conflictPath}', '{"size": 200}');
    `);
    expect(await one<{
      workspace_kind: string;
      attribution: string;
    }>(db, `
      select workspace_kind, attribution
      from public.walkthrough_storage_ledger
      where object_name = '${conflictPath}'
    `)).toEqual({ workspace_kind: "unclassified", attribution: "conflict" });

    await prepareContractGrace(db);
    await expectContractFailure(
      db,
      contractSql,
      "unclassified live Storage objects remain",
    );
  });

  it("refuses live ledger identities orphaned from parents and tombstones", async () => {
    const walkthroughDb = await createDatabase({ seedBackfill: false });
    await walkthroughDb.exec(expandSql);
    await walkthroughDb.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${personalRecordingPath()}', '{"size": 100}');
      delete from public.walkthroughs where id = '${PERSONAL_WALKTHROUGH}';
    `);
    await prepareContractGrace(walkthroughDb);
    await expectContractFailure(
      walkthroughDb,
      contractSql,
      "live Storage ledger walkthroughs are missing parents and tombstones",
    );

    const recordingDb = await createDatabase({ seedBackfill: false });
    await recordingDb.exec(expandSql);
    await recordingDb.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${personalRecordingPath()}', '{"size": 100}');
      delete from public.audio_recordings where id = '${PERSONAL_RECORDING}';
    `);
    await prepareContractGrace(recordingDb);
    await expectContractFailure(
      recordingDb,
      contractSql,
      "live Storage ledger recordings are missing parents and tombstones",
    );
  });

  it("refuses completed deletion tombstones that retain live Storage bytes", async () => {
    const recordingDb = await createDatabase({ seedBackfill: false });
    await recordingDb.exec(expandSql);
    await recordingDb.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${personalRecordingPath()}', '{"size": 100}');
      delete from public.audio_recordings where id = '${PERSONAL_RECORDING}';
      insert into public.audio_recording_deletion_tombstones(
        recording_id, owner_id, walkthrough_id, object_names, purge_after,
        status, completed_at
      ) values (
        '${PERSONAL_RECORDING}', '${OWNER}', '${PERSONAL_WALKTHROUGH}',
        array['${personalRecordingPath()}'], now() - interval '1 hour',
        'completed', now()
      );
    `);
    await prepareContractGrace(recordingDb);
    await expectContractFailure(
      recordingDb,
      contractSql,
      "completed deletion tombstones retain live Storage bytes",
    );

    const walkthroughDb = await createDatabase({ seedBackfill: false });
    await walkthroughDb.exec(expandSql);
    const path =
      `${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/media/completed.jpg`;
    await walkthroughDb.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${path}', '{"size": 100}');
      delete from public.walkthroughs where id = '${PERSONAL_WALKTHROUGH}';
      insert into public.walkthrough_deletion_tombstones(
        walkthrough_id, owner_id, object_names, purge_after, status, completed_at
      ) values (
        '${PERSONAL_WALKTHROUGH}', '${OWNER}', array['${path}'],
        now() - interval '1 hour', 'completed', now()
      );
    `);
    await prepareContractGrace(walkthroughDb);
    await expectContractFailure(
      walkthroughDb,
      contractSql,
      "completed deletion tombstones retain live Storage bytes",
    );
  });

  it("refuses Storage byte and workspace counter drift", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    await db.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${personalRecordingPath()}', '{"size": 1000}');
      update public.walkthrough_storage_ledger
      set size_bytes = 1
      where object_name = '${personalRecordingPath()}';
    `);
    await prepareContractGrace(db);
    await expectContractFailure(
      db,
      contractSql,
      "live Storage object sizes differ from the exact-path ledger",
    );

    await db.exec(`
      update public.walkthrough_storage_ledger
      set size_bytes = 1000
      where object_name = '${personalRecordingPath()}';
      update storage.objects
      set metadata = '{}'::jsonb
      where bucket_id = 'walkthrough-assets'
        and name = '${personalRecordingPath()}';
    `);
    await expectContractFailure(
      db,
      contractSql,
      "live Storage objects have invalid byte metadata",
    );

    await db.exec(`
      update storage.objects
      set metadata = '{"size": 1000}'::jsonb
      where bucket_id = 'walkthrough-assets'
        and name = '${personalRecordingPath()}';
      update public.walkthrough_storage_workspace_usage
      set used_bytes = 0, object_count = 0
      where workspace_kind = 'personal' and workspace_id = '${OWNER}';
    `);
    await expectContractFailure(
      db,
      contractSql,
      "workspace usage counters differ from the exact-path ledger",
    );
  });

  it("allows rolled-back Storage permission probes but rejects committed invalid bytes", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    await prepareContractGrace(db);
    await db.exec(contractSql);
    const probePath =
      `${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/media/probe.jpg`;

    await expect(db.exec(`
      begin;
      insert into storage.objects(bucket_id, name, metadata)
      values (
        'walkthrough-assets', '${probePath}',
        '{"mimetype": "application/json", "contentLength": 2}'
      );
      rollback;
    `)).resolves.toBeDefined();
    expect(await one<{ objects: number; ledgers: number }>(db, `
      select
        (select count(*)::integer from storage.objects
          where name = '${probePath}') objects,
        (select count(*)::integer from public.walkthrough_storage_ledger
          where object_name = '${probePath}') ledgers
    `)).toEqual({ objects: 0, ledgers: 0 });

    await expect(db.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values (
        'walkthrough-assets', '${probePath}',
        '{"mimetype": "image/jpeg"}'
      );
    `)).rejects.toThrow("walkthrough Storage object has invalid byte metadata");
    expect(await one<{ objects: number; ledgers: number }>(db, `
      select
        (select count(*)::integer from storage.objects
          where name = '${probePath}') objects,
        (select count(*)::integer from public.walkthrough_storage_ledger
          where object_name = '${probePath}') ledgers
    `)).toEqual({ objects: 0, ledgers: 0 });

    await expect(db.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${probePath}', '{"size": 100}');
    `)).resolves.toBeDefined();
    expect(await one<{ size_bytes: number }>(db, `
      select size_bytes::integer size_bytes
      from public.walkthrough_storage_ledger
      where object_name = '${probePath}' and present
    `)).toEqual({ size_bytes: 100 });
  });

  it("rolls back every contract change when a late statement fails", async () => {
    const db = await createDatabase({ seedBackfill: false });
    await db.exec(expandSql);
    await prepareContractGrace(db);
    const failingContract = contractSql.replace(
      "update private.audio_upload_rollout_config\nset enforce_reservations",
      "select 1 / 0;\n\nupdate private.audio_upload_rollout_config\nset enforce_reservations",
    );
    expect(failingContract).not.toBe(contractSql);

    await expectContractFailure(db, failingContract, "division by zero");

    expect(await one<{
      enforce_reservations: boolean;
      protection_trigger_count: number;
    }>(db, `
      select c.enforce_reservations,
        (select count(*)::integer from pg_trigger
          where tgname = 'protect_audio_recording_deletion_fields'
            and not tgisinternal) protection_trigger_count
      from private.audio_upload_rollout_config c
      where c.singleton
    `)).toEqual({
      enforce_reservations: false,
      protection_trigger_count: 0,
    });
  });

  it("enforces the contract and the tested rollback restores legacy behavior", async () => {
    const enforcementDb = await createDatabase({ seedBackfill: false });
    await enforcementDb.exec(expandSql);
    await enforcementDb.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values (
        'walkthrough-assets', '${personalRecordingPath()}', '{"size": 64}'
      );
    `);
    await prepareContractGrace(enforcementDb);
    await enforcementDb.exec(contractSql);
    await becomeAuthenticated(enforcementDb, OWNER);
    await expect(
      enforcementDb.exec(`
        update public.audio_recordings
        set deleted_at = now()
        where id = '${PERSONAL_RECORDING}';
      `),
    ).rejects.toThrow("trusted server");
    const contractDelete = await enforcementDb.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets'
        and name = '${personalRecordingPath()}';
    `);
    expect(contractDelete.at(-1)?.affectedRows).toBe(0);

    const rollbackDb = await createDatabase({ seedBackfill: false });
    await rollbackDb.exec(expandSql);
    await prepareContractGrace(rollbackDb);
    await rollbackDb.exec(contractSql);
    const rollbackSql = readFileSync(rollbackSqlPath, "utf8");
    await rollbackDb.exec(rollbackSql);
    await becomeAuthenticated(rollbackDb, OWNER);
    await expect(
      rollbackDb.exec(`
        update public.audio_recordings
        set deleted_at = now()
        where id = '${PERSONAL_RECORDING}';
        insert into storage.objects(bucket_id, name, metadata)
        values (
          'walkthrough-assets',
          '${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/recordings/99999999-3333-4333-8333-333333333333.m4a',
          '{"size": 64}'
        );
      `),
    ).resolves.toBeDefined();
  });
});

async function createDatabase(options: { seedBackfill: boolean }) {
  const database = new PGlite();
  databases.push(database);
  await database.exec(baselineSql);
  await database.exec(seedSql(options.seedBackfill));
  return database;
}

async function becomeAuthenticated(database: PGlite, actorId: string) {
  await database.exec(`
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    set session authorization authenticated;
  `);
}

async function prepareContractGrace(database: PGlite) {
  await database.exec(`
    update private.audio_upload_rollout_config
    set ledger_backfilled_at = now() - interval '29 hours'
    where singleton;
    delete from private.audio_upload_rollout_metrics;
  `);
}

async function expectContractFailure(
  database: PGlite,
  sql: string,
  message: string,
) {
  await expect(database.exec(sql)).rejects.toThrow(message);
  await database.exec("rollback");
}

async function reserve(database: PGlite, recordingId: string, limit: number) {
  return one<{ outcome: string }>(
    database,
    `select outcome from public.reserve_audio_upload_quota(
      '${recordingId}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}',
      '${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/recording-uploads/${recordingId}.m4a',
      'audio/mp4', 100, 104857600, 'free', ${limit}
    )`,
  );
}

async function one<T extends Record<string, unknown>>(
  database: PGlite,
  sql: string,
) {
  const result = await database.query<T>(sql);
  expect(result.rows).toHaveLength(1);
  return result.rows[0];
}

function seedSql(seedBackfill: boolean) {
  return `
    insert into public.organizations(id, created_by)
    values ('${ORG}', '${OWNER}');
    insert into public.organization_members(
      organization_id, user_id, role, status, joined_at, removed_at, created_at
    ) values
      ('${ORG}', '${OWNER}', 'owner', 'active', now() - interval '2 years', null, now() - interval '2 years'),
      ('${ORG}', '${FORMER_MEMBER}', 'member', 'removed', now() - interval '2 years', now() - interval '6 months', now() - interval '2 years');
    insert into public.walkthroughs(
      id, owner_id, organization_id, client_id, name
    ) values
      ('${PERSONAL_WALKTHROUGH}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}', 'Personal'),
      ('${ORG_WALKTHROUGH}', '${OWNER}', '${ORG}', '${ORG_WALKTHROUGH}', 'Organization'),
      ('${VICTIM_WALKTHROUGH}', '${OWNER}', '${ORG}', '${VICTIM_WALKTHROUGH}', 'Victim');
    insert into public.audio_recordings(
      id, owner_id, organization_id, walkthrough_id, client_id, storage_path,
      duration_ms, started_at, ended_at
    ) values
      ('${PERSONAL_RECORDING}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}',
       '${PERSONAL_RECORDING}', '${personalRecordingPath()}', 1000,
       now() - interval '1 hour', now()),
      ('${ORG_RECORDING}', '${FORMER_MEMBER}', '${ORG}', '${ORG_WALKTHROUGH}',
       '${ORG_RECORDING}', '${formerMemberOrgPath()}', 1000,
       now() - interval '1 year', now() - interval '1 year');
    ${seedBackfill ? `
      insert into public.media_assets(
        owner_id, organization_id, walkthrough_id, storage_path
      ) values
        ('${OWNER}', '${ORG}', '${VICTIM_WALKTHROUGH}', '${attackerVictimPath()}'),
        ('${OWNER}', '${ORG}', '${VICTIM_WALKTHROUGH}', '${exactRowMismatchPath()}');
      insert into storage.objects(bucket_id, name, metadata, created_at) values
        ('walkthrough-assets', '${personalRecordingPath()}', '{"size": 100}', now() - interval '1 year'),
        ('walkthrough-assets', '${formerMemberOrgPath()}', '{"size": 200}', now() - interval '1 year'),
        ('walkthrough-assets', '${attackerVictimPath()}', '{"size": 300}', now() - interval '1 month'),
        ('walkthrough-assets', '${exactRowMismatchPath()}', '{"size": 400}', now() - interval '1 month');
    ` : ""}
  `;
}

function personalRecordingPath() {
  return `${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/recordings/${PERSONAL_RECORDING}.m4a`;
}

function formerMemberOrgPath() {
  return `${FORMER_MEMBER}/walkthroughs/${ORG_WALKTHROUGH}/recordings/${ORG_RECORDING}.m4a`;
}

function attackerVictimPath() {
  return `${ATTACKER}/walkthroughs/${VICTIM_WALKTHROUGH}/media/poison.jpg`;
}

function exactRowMismatchPath() {
  return `${OWNER}/walkthroughs/${PERSONAL_WALKTHROUGH}/media/mismatch.jpg`;
}
