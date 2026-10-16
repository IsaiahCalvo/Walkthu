import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const sql = (path: string) => readFileSync(join(repoRoot, path), "utf8");
const baseSql = sql(
  "apps/web/src/test/imported-pdf-annotation-edit-postgres-baseline.sql",
);
const annotationSql = sql(
  "supabase/migrations/20260714183404_kal_353_imported_pdf_annotation_edit_contract.sql",
);
const uploadBaselineSql = sql(
  "apps/web/src/test/pdf-first-page-preview-postgres-baseline.sql",
);
const migrationSql = sql(
  "supabase/migrations/20260715045624_kal_360_persisted_pdf_first_page_previews.sql",
);
const attestationVersionTokenSql = sql(
  "supabase/migrations/20260715151831_kal_360_preview_attestation_version_token.sql",
);

const OWNER = "11111111-1111-4111-8111-111111111111";
const OUTSIDER = "22222222-2222-4222-8222-222222222222";
const WALKTHROUGH = "33333333-3333-4333-8333-333333333333";
const FLOOR = "44444444-4444-4444-8444-444444444444";
const SOURCE = "55555555-5555-4555-8555-555555555555";
const PREVIEW = "66666666-6666-4666-8666-666666666666";
const SECOND_PREVIEW = "77777777-7777-4777-8777-777777777777";
const GENERAL_JPEG = "88888888-8888-4888-8888-888888888888";
const SOURCE_PATH = `${OWNER}/${WALKTHROUGH}/source/${SOURCE}/v1/floor.pdf`;
const PREVIEW_PATH = `${OWNER}/${WALKTHROUGH}/raster/${PREVIEW}/v1/first-page.jpg`;
const REBOUND_PREVIEW_PATH = `${OWNER}/${WALKTHROUGH}/raster/${PREVIEW}/v1/canonical-first-page.jpg`;
const REBOUND_SOURCE_PATH = `${OWNER}/${WALKTHROUGH}/source/${SOURCE}/v2/floor.pdf`;
const EXISTING_FLOOR = "99999999-9999-4999-8999-999999999999";
const EXISTING_ASSET = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const IMAGE_FLOOR = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const IMAGE_SOURCE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const IMAGE_PATH = `${OWNER}/${WALKTHROUGH}/source/${IMAGE_SOURCE}/v1/floor.png`;
const PREVIEW_CLIENT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

// DB fixture/cleanup budgets are centralized in the postgres-integration
// project in vitest.config.ts; explicit per-case limits stay local.
const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-360 persisted PDF first-page preview database boundary", () => {
  it("is transactional, JPEG-scoped, service-only, and preserves PDF raster derivatives", () => {
    const executable = migrationSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));

    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(migrationSql).toContain("set local lock_timeout = '5s'");
    expect(migrationSql).toMatch(
      /where kind = 'raster'[\s\S]{0,120}?and format = 'jpeg'[\s\S]{0,120}?and original_filename = 'first-page\.jpg'[\s\S]{0,120}?and deleted_at is null/i,
    );
    expect(migrationSql).toMatch(
      /grant execute on function public\.create_walkthrough_pdf_upload_scaffold[\s\S]+?to service_role/i,
    );
    expect(migrationSql).toMatch(
      /asset\.height,\s+asset\.source_asset_id/i,
    );
    expect(migrationSql).not.toMatch(
      /where kind = 'raster' and deleted_at is null/i,
    );
  });

  it("installs over an active legacy PDF without a preview so rollout can backfill it", async () => {
    const database = await databaseBeforeMigration();
    await database.exec(`
      insert into auth.users(id) values ('${OWNER}');
      insert into public.walkthroughs(id, owner_id, client_id, name, status)
      values ('${WALKTHROUGH}', '${OWNER}', 'legacy-walk', 'Legacy', 'field-ready');
      insert into public.floors(
        id, owner_id, walkthrough_id, client_id, name, level_index,
        active_asset_id
      ) values (
        '${FLOOR}', '${OWNER}', '${WALKTHROUGH}', 'legacy-floor', 'Legacy', 0,
        null
      );
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
        storage_path, original_filename
      ) values (
        '${SOURCE}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}', 'legacy-pdf',
        'source', 'pdf', '${SOURCE_PATH}', 'legacy.pdf'
      );
      update public.floors set active_asset_id = '${SOURCE}' where id = '${FLOOR}';
    `);

    await expect(database.exec(migrationSql)).resolves.toBeDefined();
  });

  it("keeps legacy PDF scaffolds compatible until explicit enforcement activation", async () => {
    const database = await deployedDatabase();
    await database.query(`
      select public.create_walkthrough_upload_scaffold(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}', null,
        'generic-walk', 'generic-floor', 'generic-source', 'Generic PDF',
        'pdf', '${SOURCE_PATH}', 'generic.pdf'
      )
    `);
    await database.exec(`
      insert into storage.objects(bucket_id, name)
      values ('walkthrough-assets', '${SOURCE_PATH}')
    `);
    await expect(
      database.query(`
        select public.finalize_walkthrough_upload_scaffold(
          '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}', '${SOURCE_PATH}'
        )
      `),
    ).resolves.toBeDefined();

    await expect(activatePreviewEnforcement(database)).rejects.toThrow(
      /active PDF requires exactly one live first-page preview/i,
    );
    await database.exec(`
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
        storage_path, original_filename, width, height, source_asset_id
      ) values (
        '${PREVIEW}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}', 'backfill-preview',
        'raster', 'jpeg', '${PREVIEW_PATH}', 'first-page.jpg', 800, 1000,
        '${SOURCE}'
      )
    `);
    await expect(activatePreviewEnforcement(database)).rejects.toThrow(
      /preview storage object is missing/i,
    );
    await database.exec(`
      insert into storage.objects(bucket_id, name)
      values ('walkthrough-assets', '${PREVIEW_PATH}')
    `);
    await attestPreview(database, PREVIEW_PATH);
    await expect(activatePreviewEnforcement(database)).resolves.toBe(true);

    await expect(
      database.query(`
        select public.create_walkthrough_upload_scaffold(
          'aaaaaaaa-1111-4111-8111-111111111111',
          'bbbbbbbb-1111-4111-8111-111111111111',
          'cccccccc-1111-4111-8111-111111111111', '${OWNER}', null,
          'blocked-walk', 'blocked-floor', 'blocked-source', 'Blocked PDF',
          'pdf', '${OWNER}/blocked/source.pdf', 'blocked.pdf'
        )
      `),
    ).rejects.toThrow(/require a first-page preview/i);
  });

  it("refuses activation when an active preview object has no byte attestation", async () => {
    const database = await deployedDatabase();
    await database.exec(`
      insert into public.walkthroughs(id, owner_id, client_id, name, status)
      values ('${WALKTHROUGH}', '${OWNER}', 'legacy-walk', 'Legacy', 'field-ready');
      insert into public.floors(
        id, owner_id, walkthrough_id, client_id, name, level_index,
        active_asset_id
      ) values (
        '${FLOOR}', '${OWNER}', '${WALKTHROUGH}', 'legacy-floor', 'Legacy', 0,
        null
      );
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
        storage_path, original_filename
      ) values (
        '${SOURCE}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}', 'legacy-pdf',
        'source', 'pdf', '${SOURCE_PATH}', 'legacy.pdf'
      );
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
        storage_path, original_filename, width, height, source_asset_id
      ) values (
        '${PREVIEW}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}', 'preview',
        'raster', 'jpeg', '${PREVIEW_PATH}', 'first-page.jpg', 800, 1000,
        '${SOURCE}'
      );
      insert into storage.objects(bucket_id, name)
      values ('walkthrough-assets', '${PREVIEW_PATH}');
      update public.floors set active_asset_id = '${SOURCE}' where id = '${FLOOR}';
    `);

    await expect(activatePreviewEnforcement(database)).rejects.toThrow(
      /validated byte attestation/i,
    );
    await expect(attestPreview(database, PREVIEW_PATH)).resolves.toBe(true);
    await expect(activatePreviewEnforcement(database)).resolves.toBe(true);
  });

  it("creates the PDF and bounded JPEG preview atomically and enforces their relationship", async () => {
    const database = await deployedDatabase();

    const privileges = await database.query<{
      serviceCreate: boolean;
      authenticatedCreate: boolean;
      anonCreate: boolean;
      serviceFinalize: boolean;
      authenticatedFinalize: boolean;
      anonFinalize: boolean;
      serviceAttestationStatus: boolean;
      authenticatedAttestationStatus: boolean;
    }>(`
      select
        has_function_privilege(
          'service_role',
          'public.create_walkthrough_pdf_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text,uuid,text,text,integer,integer)',
          'execute'
        ) "serviceCreate",
        has_function_privilege(
          'authenticated',
          'public.create_walkthrough_pdf_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text,uuid,text,text,integer,integer)',
          'execute'
        ) "authenticatedCreate",
        has_function_privilege(
          'anon',
          'public.create_walkthrough_pdf_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text,uuid,text,text,integer,integer)',
          'execute'
        ) "anonCreate",
        has_function_privilege(
          'service_role',
          'public.finalize_walkthrough_pdf_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text)',
          'execute'
        ) "serviceFinalize",
        has_function_privilege(
          'authenticated',
          'public.finalize_walkthrough_pdf_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text)',
          'execute'
        ) "authenticatedFinalize",
        has_function_privilege(
          'anon',
          'public.finalize_walkthrough_pdf_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text)',
          'execute'
        ) "anonFinalize",
        has_function_privilege(
          'service_role',
          'public.pdf_first_page_preview_attestation_current(uuid,text)',
          'execute'
        ) "serviceAttestationStatus",
        has_function_privilege(
          'authenticated',
          'public.pdf_first_page_preview_attestation_current(uuid,text)',
          'execute'
        ) "authenticatedAttestationStatus"
    `);
    expect(privileges.rows).toEqual([
      {
        serviceCreate: true,
        authenticatedCreate: false,
        anonCreate: false,
        serviceFinalize: true,
        authenticatedFinalize: false,
        anonFinalize: false,
        serviceAttestationStatus: true,
        authenticatedAttestationStatus: false,
      },
    ]);

    await expect(createPdfScaffold(database, { width: 0 })).rejects.toThrow(
      /bounded JPEG preview/i,
    );
    const rolledBack = await database.query<{ count: number }>(`
      select count(*)::integer count from public.walkthroughs
    `);
    expect(rolledBack.rows[0]?.count).toBe(0);

    await expect(createPdfScaffold(database)).resolves.toBe(true);
    const assets = await database.query<{
      id: string;
      kind: string;
      format: string;
      sourceAssetId: string | null;
    }>(`
      select id, kind, format, source_asset_id "sourceAssetId"
      from public.floor_assets
      order by kind, id
    `);
    expect(assets.rows).toEqual([
      {
        id: PREVIEW,
        kind: "raster",
        format: "jpeg",
        sourceAssetId: SOURCE,
      },
      {
        id: SOURCE,
        kind: "source",
        format: "pdf",
        sourceAssetId: null,
      },
    ]);

    await expect(
      database.exec(`
        update public.floor_assets
        set owner_id = '${OUTSIDER}'
        where id = '${PREVIEW}'
      `),
    ).rejects.toThrow(/match a live source PDF/i);

    await expect(
      database.exec(`
        insert into public.floor_assets(
          id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
          storage_path, original_filename, width, height, source_asset_id
        ) values (
          '${SECOND_PREVIEW}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}',
          'second-preview', 'raster', 'jpeg',
          '${OWNER}/${WALKTHROUGH}/raster/${SECOND_PREVIEW}/v1/first-page.jpg',
          'first-page.jpg', 800, 1000, '${SOURCE}'
        )
      `),
    ).rejects.toThrow(/unique constraint/i);

    await database.exec(`
        insert into public.floor_assets(
          id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
          storage_path, original_filename, source_asset_id
        ) values (
          '${SECOND_PREVIEW}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}',
          'pdf-raster', 'raster', 'pdf',
          '${OWNER}/${WALKTHROUGH}/raster/${SECOND_PREVIEW}/v1/editable.pdf',
          'editable.pdf', '${SOURCE}'
        )
      `);
    await insertGeneralJpegRasterDerivative(database);
    const derivativeFormats = await database.query<{
      format: string;
      originalFilename: string;
    }>(`
      select format, original_filename "originalFilename"
      from public.floor_assets
      where id in ('${SECOND_PREVIEW}', '${GENERAL_JPEG}')
      order by id
    `);
    expect(derivativeFormats.rows).toEqual([
      { format: "pdf", originalFilename: "editable.pdf" },
      { format: "jpeg", originalFilename: "page-2.jpg" },
    ]);
  });

  it("invalidates an attestation when the stored preview object version changes", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name) values
        ('walkthrough-assets', '${SOURCE_PATH}'),
        ('walkthrough-assets', '${PREVIEW_PATH}');
    `);
    await expect(attestPreview(database, PREVIEW_PATH)).resolves.toBe(true);
    await database.exec(`
      update storage.objects
      set metadata = '{"eTag":"replaced"}'
      where bucket_id = 'walkthrough-assets' and name = '${PREVIEW_PATH}'
    `);

    await expect(finalizePdfScaffold(database, PREVIEW_PATH)).rejects.toThrow(
      /validated byte attestation/i,
    );
  });

  it("refuses to attest bytes when the storage version changed during validation", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name) values
        ('walkthrough-assets', '${PREVIEW_PATH}');
    `);
    const before = await database.query<{
      id: string;
      updatedAt: string;
    }>(`
      select id, updated_at "updatedAt" from storage.objects
      where bucket_id = 'walkthrough-assets' and name = '${PREVIEW_PATH}'
    `);
    await database.exec(`
      update storage.objects
      set updated_at = updated_at + interval '1 second'
      where bucket_id = 'walkthrough-assets' and name = '${PREVIEW_PATH}'
    `);
    const validatedAt = new Date(before.rows[0]!.updatedAt).toISOString();

    await expect(
      database.query(`
        select public.attest_pdf_first_page_preview(
          '${PREVIEW}', '${SOURCE}', '${PREVIEW_PATH}', 800, 1000, 50,
          '${"a".repeat(64)}', '${before.rows[0]?.id}',
          '${validatedAt}', null
        )
      `),
    ).rejects.toThrow(/storage object is missing/i);
  });

  it("binds validation to an opaque server token for the exact storage version", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${PREVIEW_PATH}', '{"eTag":"validated"}')
    `);
    const version = await database.query<{ token: string }>(`
      select storage_version_token token
      from public.get_pdf_first_page_preview_storage_version_token(
        '${PREVIEW_PATH}'
      )
    `);
    expect(version.rows[0]?.token).toMatch(/^[0-9a-f]{64}$/);

    await database.exec(`
      update storage.objects
      set updated_at = updated_at + interval '1 microsecond'
      where bucket_id = 'walkthrough-assets' and name = '${PREVIEW_PATH}'
    `);

    await expect(
      database.query(`
        select public.attest_pdf_first_page_preview_version(
          '${PREVIEW}', '${SOURCE}', '${PREVIEW_PATH}', 800, 1000, 50,
          '${"a".repeat(64)}', '${version.rows[0]?.token}'
        )
      `),
    ).rejects.toThrow(/storage version changed/i);
  });

  it("keeps token, atomic publication, and cleanup acknowledgement service-only", async () => {
    const database = await deployedDatabase();
    const privileges = await database.query<{
      serviceToken: boolean;
      authenticatedToken: boolean;
      serviceLegacyVersion: boolean;
      serviceLegacyAttest: boolean;
      servicePublish: boolean;
      authenticatedPublish: boolean;
      serviceConfirm: boolean;
      authenticatedConfirm: boolean;
      serviceAcknowledge: boolean;
      authenticatedAcknowledge: boolean;
    }>(`
      select
        has_function_privilege(
          'service_role',
          'public.get_pdf_first_page_preview_storage_version_token(text)',
          'execute'
        ) "serviceToken",
        has_function_privilege(
          'authenticated',
          'public.get_pdf_first_page_preview_storage_version_token(text)',
          'execute'
        ) "authenticatedToken",
        has_function_privilege(
          'service_role',
          'public.get_pdf_first_page_preview_storage_version(text)',
          'execute'
        ) "serviceLegacyVersion",
        has_function_privilege(
          'service_role',
          'public.attest_pdf_first_page_preview(uuid,uuid,text,integer,integer,bigint,text,uuid,timestamptz,jsonb)',
          'execute'
        ) "serviceLegacyAttest",
        has_function_privilege(
          'service_role',
          'public.publish_pdf_first_page_preview_attestation(uuid,uuid,uuid,text,integer,integer,bigint,text,text,text)',
          'execute'
        ) "servicePublish",
        has_function_privilege(
          'authenticated',
          'public.publish_pdf_first_page_preview_attestation(uuid,uuid,uuid,text,integer,integer,bigint,text,text,text)',
          'execute'
        ) "authenticatedPublish",
        has_function_privilege(
          'service_role',
          'public.pdf_first_page_preview_publication_current(uuid,uuid,text,text,text)',
          'execute'
        ) "serviceConfirm",
        has_function_privilege(
          'authenticated',
          'public.pdf_first_page_preview_publication_current(uuid,uuid,text,text,text)',
          'execute'
        ) "authenticatedConfirm",
        has_function_privilege(
          'service_role',
          'public.acknowledge_pdf_preview_object_cleanup(text)',
          'execute'
        ) "serviceAcknowledge",
        has_function_privilege(
          'authenticated',
          'public.acknowledge_pdf_preview_object_cleanup(text)',
          'execute'
        ) "authenticatedAcknowledge"
    `);
    expect(privileges.rows).toEqual([{
      serviceToken: true,
      authenticatedToken: false,
      serviceLegacyVersion: true,
      serviceLegacyAttest: true,
      servicePublish: true,
      authenticatedPublish: false,
      serviceConfirm: true,
      authenticatedConfirm: false,
      serviceAcknowledge: true,
      authenticatedAcknowledge: false,
    }]);
  });

  it("atomically switches, attests, and queues the old preview object", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name, metadata) values
        ('walkthrough-assets', '${PREVIEW_PATH}', '{"eTag":"old"}'),
        ('walkthrough-assets', '${REBOUND_PREVIEW_PATH}', '{"eTag":"new"}')
    `);
    const version = await database.query<{ token: string }>(`
      select storage_version_token token
      from public.get_pdf_first_page_preview_storage_version_token(
        '${REBOUND_PREVIEW_PATH}'
      )
    `);

    const published = await database.query<{ oldPath: string }>(`
      select public.publish_pdf_first_page_preview_attestation(
        '${PREVIEW}', '${SOURCE}', '${PREVIEW_CLIENT}',
        '${REBOUND_PREVIEW_PATH}', 800, 1000, 50,
        '${"a".repeat(64)}', '${version.rows[0]?.token}', '${PREVIEW_PATH}'
      ) "oldPath"
    `);

    expect(published.rows).toEqual([{ oldPath: PREVIEW_PATH }]);
    const state = await database.query<{
      storagePath: string;
      attested: boolean;
      cleanupStatus: string;
    }>(`
      select
        preview.storage_path "storagePath",
        private.pdf_first_page_preview_is_attested(
          preview.id,
          preview.storage_path
        ) attested,
        cleanup.status "cleanupStatus"
      from public.floor_assets preview
      join private.pdf_preview_object_cleanup_outbox cleanup
        on cleanup.storage_path = '${PREVIEW_PATH}'
      where preview.id = '${PREVIEW}'
    `);
    expect(state.rows).toEqual([{
      storagePath: REBOUND_PREVIEW_PATH,
      attested: true,
      cleanupStatus: "pending",
    }]);
    const confirmation = await database.query<{ current: boolean }>(`
      select public.pdf_first_page_preview_publication_current(
        '${PREVIEW}', '${SOURCE}', '${REBOUND_PREVIEW_PATH}',
        '${version.rows[0]?.token}', '${PREVIEW_PATH}'
      ) current
    `);
    expect(confirmation.rows).toEqual([{ current: true }]);
    const rejectedConfirmations = await database.query<{
      wrongToken: boolean;
      wrongSource: boolean;
      wrongOldPath: boolean;
    }>(`
      select
        public.pdf_first_page_preview_publication_current(
          '${PREVIEW}', '${SOURCE}', '${REBOUND_PREVIEW_PATH}',
          '${"c".repeat(64)}', '${PREVIEW_PATH}'
        ) "wrongToken",
        public.pdf_first_page_preview_publication_current(
          '${PREVIEW}', '${SECOND_PREVIEW}', '${REBOUND_PREVIEW_PATH}',
          '${version.rows[0]?.token}', '${PREVIEW_PATH}'
        ) "wrongSource",
        public.pdf_first_page_preview_publication_current(
          '${PREVIEW}', '${SOURCE}', '${REBOUND_PREVIEW_PATH}',
          '${version.rows[0]?.token}', 'unrelated/old-preview.jpg'
        ) "wrongOldPath"
    `);
    expect(rejectedConfirmations.rows).toEqual([{
      wrongToken: false,
      wrongSource: false,
      wrongOldPath: false,
    }]);
  });

  it("rejects unbounded client IDs and preview identity drift before publication", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name)
      values ('walkthrough-assets', '${REBOUND_PREVIEW_PATH}')
    `);
    const version = await database.query<{ token: string }>(`
      select storage_version_token token
      from public.get_pdf_first_page_preview_storage_version_token(
        '${REBOUND_PREVIEW_PATH}'
      )
    `);

    await expect(
      database.query(`
        select public.publish_pdf_first_page_preview_attestation(
          '${PREVIEW}', '${SOURCE}', 'not-a-uuid',
          '${REBOUND_PREVIEW_PATH}', 800, 1000, 50,
          '${"a".repeat(64)}', '${version.rows[0]?.token}', '${PREVIEW_PATH}'
        )
      `),
    ).rejects.toThrow(/uuid/i);

    await database.exec(`
      set session_replication_role = replica;
      update public.floor_assets set owner_id = '${OUTSIDER}'
      where id = '${PREVIEW}';
      set session_replication_role = origin;
    `);
    await expect(
      database.query(`
        select public.publish_pdf_first_page_preview_attestation(
          '${PREVIEW}', '${SOURCE}', '${PREVIEW_CLIENT}',
          '${REBOUND_PREVIEW_PATH}', 800, 1000, 50,
          '${"a".repeat(64)}', '${version.rows[0]?.token}', '${PREVIEW_PATH}'
        )
      `),
    ).rejects.toThrow(/repair state changed/i);
  });

  it("rolls back the preview switch and cleanup record when attestation fails", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${REBOUND_PREVIEW_PATH}', '{"eTag":"validated"}')
    `);
    const version = await database.query<{ token: string }>(`
      select storage_version_token token
      from public.get_pdf_first_page_preview_storage_version_token(
        '${REBOUND_PREVIEW_PATH}'
      )
    `);
    await database.exec(`
      update storage.objects
      set metadata = '{"eTag":"changed"}'
      where bucket_id = 'walkthrough-assets' and name = '${REBOUND_PREVIEW_PATH}'
    `);

    await expect(
      database.query(`
        select public.publish_pdf_first_page_preview_attestation(
          '${PREVIEW}', '${SOURCE}', '${PREVIEW_CLIENT}',
          '${REBOUND_PREVIEW_PATH}', 800, 1000, 50,
          '${"a".repeat(64)}', '${version.rows[0]?.token}', '${PREVIEW_PATH}'
        )
      `),
    ).rejects.toThrow(/storage version changed/i);
    const state = await database.query<{
      storagePath: string;
      cleanupCount: number;
    }>(`
      select preview.storage_path "storagePath", (
        select count(*)::integer
        from private.pdf_preview_object_cleanup_outbox
      ) "cleanupCount"
      from public.floor_assets preview
      where preview.id = '${PREVIEW}'
    `);
    expect(state.rows).toEqual([{
      storagePath: PREVIEW_PATH,
      cleanupCount: 0,
    }]);
  });

  it("never publishes a new preview row when atomic attestation fails", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await database.exec(`
      delete from public.floor_assets where id = '${PREVIEW}';
      insert into storage.objects(bucket_id, name, metadata)
      values ('walkthrough-assets', '${PREVIEW_PATH}', '{"eTag":"validated"}')
    `);
    const version = await database.query<{ token: string }>(`
      select storage_version_token token
      from public.get_pdf_first_page_preview_storage_version_token(
        '${PREVIEW_PATH}'
      )
    `);
    await database.exec(`
      update storage.objects
      set metadata = '{"eTag":"changed"}'
      where bucket_id = 'walkthrough-assets' and name = '${PREVIEW_PATH}'
    `);

    await expect(
      database.query(`
        select public.publish_pdf_first_page_preview_attestation(
          '${PREVIEW}', '${SOURCE}', '${PREVIEW_CLIENT}',
          '${PREVIEW_PATH}', 800, 1000, 50,
          '${"a".repeat(64)}', '${version.rows[0]?.token}', null
        )
      `),
    ).rejects.toThrow(/storage version changed/i);
    const state = await database.query<{
      previewCount: number;
      cleanupCount: number;
    }>(`
      select
        (
          select count(*)::integer from public.floor_assets
          where id = '${PREVIEW}'
        ) "previewCount",
        (
          select count(*)::integer
          from private.pdf_preview_object_cleanup_outbox
        ) "cleanupCount"
    `);
    expect(state.rows).toEqual([{ previewCount: 0, cleanupCount: 0 }]);
  });

  it("rebinds and finalizes only when both exact storage objects exist", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);

    const rebound = await database.query<{ result: boolean }>(`
      select public.rebind_walkthrough_pdf_preview_path(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${PREVIEW}', '${OWNER}',
        '${REBOUND_PREVIEW_PATH}'
      ) result
    `);
    expect(rebound.rows[0]?.result).toBe(true);

    await database.exec(`
      insert into storage.objects(bucket_id, name)
      values ('walkthrough-assets', '${SOURCE_PATH}')
    `);
    await expect(
      finalizePdfScaffold(database, REBOUND_PREVIEW_PATH),
    ).rejects.toThrow(/objects are missing/i);

    const before = await database.query<{ activeAssetId: string | null }>(`
      select active_asset_id "activeAssetId" from public.floors
      where id = '${FLOOR}'
    `);
    expect(before.rows[0]?.activeAssetId).toBeNull();

    await database.exec(`
      insert into storage.objects(bucket_id, name)
      values ('walkthrough-assets', '${REBOUND_PREVIEW_PATH}')
    `);
    await attestPreview(database, REBOUND_PREVIEW_PATH);
    await expect(
      finalizePdfScaffold(database, REBOUND_PREVIEW_PATH),
    ).resolves.toBe(true);

    const after = await database.query<{
      activeAssetId: string;
      status: string;
    }>(`
      select floor.active_asset_id "activeAssetId", scaffold.status
      from public.floors floor
      join private.walkthrough_upload_scaffolds scaffold
        on scaffold.floor_id = floor.id
      where floor.id = '${FLOOR}'
    `);
    expect(after.rows).toEqual([
      { activeAssetId: SOURCE, status: "finalized" },
    ]);
  });

  it("enforces exactly one live marker preview for every newly activated PDF across direct writes", async () => {
    const database = await deployedDatabase();
    await seedExistingWalkthrough(database);
    await activatePreviewEnforcement(database);

    await expect(
      database.exec(`
        begin;
        insert into public.floors(
          id, owner_id, walkthrough_id, client_id, name, level_index,
          active_asset_id
        ) values (
          '${FLOOR}', '${OWNER}', '${WALKTHROUGH}', 'direct-floor', 'Direct', 4,
          null
        );
        insert into public.floor_assets(
          id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
          storage_path, original_filename
        ) values (
          '${SOURCE}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}', 'direct-source',
          'source', 'pdf', '${SOURCE_PATH}', 'direct.pdf'
        );
        update public.floors set active_asset_id = '${SOURCE}' where id = '${FLOOR}';
        commit;
      `),
    ).rejects.toThrow(/active PDF requires exactly one live first-page preview/i);

    await database.exec(`
      begin;
      insert into public.floors(
        id, owner_id, walkthrough_id, client_id, name, level_index,
        active_asset_id
      ) values (
        '${FLOOR}', '${OWNER}', '${WALKTHROUGH}', 'direct-floor', 'Direct', 4,
        null
      );
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
        storage_path, original_filename
      ) values (
        '${SOURCE}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}', 'direct-source',
        'source', 'pdf', '${SOURCE_PATH}', 'direct.pdf'
      );
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
        storage_path, original_filename, width, height, source_asset_id
      ) values (
        '${PREVIEW}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}', 'direct-preview',
        'raster', 'jpeg', '${PREVIEW_PATH}', 'first-page.jpg', 800, 1000,
        '${SOURCE}'
      );
      update public.floors set active_asset_id = '${SOURCE}' where id = '${FLOOR}';
      commit;
    `);

    for (const mutation of [
      `delete from public.floor_assets where id = '${PREVIEW}'`,
      `update public.floor_assets set deleted_at = now() where id = '${PREVIEW}'`,
      `update public.floor_assets set source_asset_id = null where id = '${PREVIEW}'`,
    ]) {
      await expect(database.exec(mutation)).rejects.toThrow(
        /active PDF requires exactly one live first-page preview|bounded JPEG preview/i,
      );
    }
  });

  it("rolls back an exact PDF-preview pair and tombstones both object paths", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);

    const rollback = await database.query<{ path: string }>(`
      select public.rollback_unfinished_walkthrough_upload(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}'
      ) path
    `);
    expect(rollback.rows[0]?.path).toBe(SOURCE_PATH);

    const result = await database.query<{
      deleted: boolean;
      status: string;
      objectNames: string[];
    }>(`
      select
        walkthrough.deleted_at is not null deleted,
        scaffold.status,
        tombstone.object_names "objectNames"
      from public.walkthroughs walkthrough
      join private.walkthrough_upload_scaffolds scaffold
        on scaffold.walkthrough_id = walkthrough.id
      join public.walkthrough_deletion_tombstones tombstone
        on tombstone.walkthrough_id = walkthrough.id
      where walkthrough.id = '${WALKTHROUGH}'
    `);
    expect(result.rows).toEqual([
      {
        deleted: true,
        status: "canceled",
        objectNames: [PREVIEW_PATH, SOURCE_PATH].sort(),
      },
    ]);
  });

  it("refuses rollback when non-preview raster derivatives exist", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await insertPdfRasterDerivative(database);
    await insertGeneralJpegRasterDerivative(database);

    const rollback = await database.query<{ path: string | null }>(`
      select public.rollback_unfinished_walkthrough_upload(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}'
      ) path
    `);
    expect(rollback.rows[0]?.path).toBeNull();

    const state = await database.query<{
      deleted: boolean;
      pdfRasterCount: number;
      jpegRasterCount: number;
    }>(`
      select
        walkthrough.deleted_at is not null deleted,
        (
          select count(*)::integer
          from public.floor_assets asset
          where asset.kind = 'raster' and asset.format = 'pdf'
        ) "pdfRasterCount",
        (
          select count(*)::integer
          from public.floor_assets asset
          where asset.kind = 'raster'
            and asset.format = 'jpeg'
            and asset.original_filename = 'page-2.jpg'
        ) "jpegRasterCount"
      from public.walkthroughs walkthrough
      where walkthrough.id = '${WALKTHROUGH}'
    `);
    expect(state.rows).toEqual([
      { deleted: false, pdfRasterCount: 1, jpegRasterCount: 1 },
    ]);
  });

  it("supports soft preview replacement and cascades source soft deletion", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);

    await database.exec(`
      update public.floor_assets set deleted_at = now()
      where id = '${PREVIEW}'
    `);
    await database.exec(`
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
        storage_path, original_filename, width, height, source_asset_id
      ) values (
        '${SECOND_PREVIEW}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}',
        'replacement-preview', 'raster', 'jpeg',
        '${OWNER}/${WALKTHROUGH}/raster/${SECOND_PREVIEW}/v1/first-page.jpg',
        'first-page.jpg', 800, 1000, '${SOURCE}'
      )
    `);
    await insertGeneralJpegRasterDerivative(database);

    await database.exec(`
      update public.floor_assets set deleted_at = now()
      where id = '${SOURCE}'
    `);
    const rows = await database.query<{
      id: string;
      deleted: boolean;
    }>(`
      select id, deleted_at is not null deleted
      from public.floor_assets
      order by id
    `);
    expect(rows.rows).toEqual([
      { id: SOURCE, deleted: true },
      { id: PREVIEW, deleted: true },
      { id: SECOND_PREVIEW, deleted: true },
      { id: GENERAL_JPEG, deleted: false },
    ].sort((left, right) => left.id.localeCompare(right.id)));
  });

  it("hard-deletes source and walkthrough rows without an FK-trigger deadlock", async () => {
    const sourceDatabase = await deployedDatabase();
    await createPdfScaffold(sourceDatabase);
    await insertPdfRasterDerivative(sourceDatabase);
    await insertGeneralJpegRasterDerivative(sourceDatabase);
    await expect(
      sourceDatabase.exec(`delete from public.floor_assets where id = '${SOURCE}'`),
    ).resolves.toBeDefined();
    const afterSourceDelete = await sourceDatabase.query<{
      id: string;
      format: string;
      sourceAssetId: string | null;
    }>(`
      select id, format, source_asset_id "sourceAssetId"
      from public.floor_assets
      order by id
    `);
    expect(afterSourceDelete.rows).toEqual([
      { id: SECOND_PREVIEW, format: "pdf", sourceAssetId: null },
      { id: GENERAL_JPEG, format: "jpeg", sourceAssetId: null },
    ]);

    const walkthroughDatabase = await deployedDatabase();
    await createPdfScaffold(walkthroughDatabase);
    await expect(
      walkthroughDatabase.exec(`
        delete from private.walkthrough_upload_scaffolds
        where walkthrough_id = '${WALKTHROUGH}';
        delete from public.walkthroughs where id = '${WALKTHROUGH}';
      `),
    ).resolves.toBeDefined();
    const afterWalkthroughDelete = await walkthroughDatabase.query<{
      assets: number;
      floors: number;
    }>(`
      select
        (select count(*)::integer from public.floor_assets) assets,
        (select count(*)::integer from public.floors) floors
    `);
    expect(afterWalkthroughDelete.rows).toEqual([{ assets: 0, floors: 0 }]);
  });

  it("returns source_asset_id for the token-bound public preview payload", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name) values
        ('walkthrough-assets', '${SOURCE_PATH}'),
        ('walkthrough-assets', '${PREVIEW_PATH}');
    `);
    await attestPreview(database, PREVIEW_PATH);
    await finalizePdfScaffold(database, PREVIEW_PATH);
    await database.exec(`
      insert into public.share_links(
        token_hash, walkthrough_id, expires_at, created_at
      ) values (
        encode(extensions.digest('share-token', 'sha256'), 'hex'),
        '${WALKTHROUGH}', now() + interval '1 day', now()
      )
    `);

    const shared = await database.query<{ floors: unknown }>(`
      select floors
      from public.get_public_share_walkthrough('share-token')
    `);
    const floors = shared.rows[0]?.floors as Array<{
      floor_assets: Array<{ id: string; source_asset_id: string | null }>;
    }>;
    expect(floors[0]?.floor_assets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: SOURCE, source_asset_id: null }),
        expect.objectContaining({ id: PREVIEW, source_asset_id: SOURCE }),
      ]),
    );
  });

  it("makes a finalized preview object immutable without changing source or other raster workflows", async () => {
    const database = await deployedDatabase();
    await createPdfScaffold(database);
    await insertGeneralJpegRasterDerivative(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name, metadata) values
        ('walkthrough-assets', '${SOURCE_PATH}', '{"size": 100}'),
        ('walkthrough-assets', '${PREVIEW_PATH}', '{"size": 50}'),
        ('walkthrough-assets', '${OWNER}/${WALKTHROUGH}/raster/${GENERAL_JPEG}/v1/page-2.jpg', '{"size": 25}')
    `);
    await attestPreview(database, PREVIEW_PATH);
    await finalizePdfScaffold(database, PREVIEW_PATH);

    await database.exec(`
      set role authenticated;
      set request.jwt.claim.sub = '${OWNER}';
    `);
    for (const mutation of [
      `update public.floor_assets set width = 801 where id = '${PREVIEW}'`,
      `delete from public.floor_assets where id = '${PREVIEW}'`,
    ]) {
      const result = await database.exec(mutation);
      expect(result.at(-1)?.affectedRows).toBe(0);
    }
    for (const mutation of [
      `update storage.objects set metadata = '{"size": 51}' where name = '${PREVIEW_PATH}'`,
      `delete from storage.objects where name = '${PREVIEW_PATH}'`,
    ]) {
      const result = await database.exec(mutation);
      expect(result.at(-1)?.affectedRows).toBe(0);
    }
    const sourceUpdate = await database.exec(`
      update storage.objects set metadata = '{"size": 101}'
      where name = '${SOURCE_PATH}'
    `);
    expect(sourceUpdate.at(-1)?.affectedRows).toBe(1);
    const otherRasterDelete = await database.exec(`
      delete from storage.objects
      where name = '${OWNER}/${WALKTHROUGH}/raster/${GENERAL_JPEG}/v1/page-2.jpg'
    `);
    expect(otherRasterDelete.at(-1)?.affectedRows).toBe(1);
    await database.exec("reset role; reset request.jwt.claim.sub;");

    const retained = await database.query<{ count: number }>(`
      select count(*)::integer count from storage.objects
      where name = '${PREVIEW_PATH}'
    `);
    expect(retained.rows[0]?.count).toBe(1);
  });

  it("lets a rollout-era previewless PDF upload be canceled", async () => {
    const database = await deployedDatabase();
    await seedExistingWalkthrough(database);
    await database.query(`
      select public.create_existing_floor_upload_scaffold(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}',
        'legacy-floor', 'legacy-source', 'Legacy PDF', 7, 'pdf',
        '${SOURCE_PATH}', 'legacy.pdf'
      )
    `);

    const rollback = await database.query<{ paths: string[] | null }>(`
      select public.rollback_existing_floor_upload(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}'
      ) paths
    `);

    expect(rollback.rows[0]?.paths).toEqual([SOURCE_PATH]);
  });

  it("supports multiple atomic existing-floor uploads and exact object finalization", async () => {
    const database = await deployedDatabase();
    await seedExistingWalkthrough(database);

    const privileges = await database.query<{
      serviceCreate: boolean;
      authenticatedCreate: boolean;
      serviceFinalize: boolean;
      authenticatedFinalize: boolean;
      serviceRollback: boolean;
      authenticatedRollback: boolean;
    }>(`
      select
        has_function_privilege(
          'service_role',
          'public.create_existing_floor_pdf_upload_scaffold(uuid,uuid,uuid,uuid,text,text,text,integer,text,text,uuid,text,text,integer,integer)',
          'execute'
        ) "serviceCreate",
        has_function_privilege(
          'authenticated',
          'public.create_existing_floor_pdf_upload_scaffold(uuid,uuid,uuid,uuid,text,text,text,integer,text,text,uuid,text,text,integer,integer)',
          'execute'
        ) "authenticatedCreate",
        has_function_privilege(
          'service_role',
          'public.finalize_existing_floor_pdf_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text)',
          'execute'
        ) "serviceFinalize",
        has_function_privilege(
          'authenticated',
          'public.finalize_existing_floor_pdf_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text)',
          'execute'
        ) "authenticatedFinalize",
        has_function_privilege(
          'service_role',
          'public.rollback_existing_floor_upload(uuid,uuid,uuid,uuid)',
          'execute'
        ) "serviceRollback",
        has_function_privilege(
          'authenticated',
          'public.rollback_existing_floor_upload(uuid,uuid,uuid,uuid)',
          'execute'
        ) "authenticatedRollback"
    `);
    expect(privileges.rows).toEqual([
      {
        serviceCreate: true,
        authenticatedCreate: false,
        serviceFinalize: true,
        authenticatedFinalize: false,
        serviceRollback: true,
        authenticatedRollback: false,
      },
    ]);

    await expect(
      createExistingPdfScaffold(database, { actorId: OUTSIDER }),
    ).rejects.toThrow(/authorization failed/i);
    await expect(
      createExistingPdfScaffold(database, { width: 0 }),
    ).rejects.toThrow(/preview scaffold input is invalid/i);
    const afterRejected = await database.query<{ count: number }>(`
      select count(*)::integer count
      from public.floors
      where id = '${FLOOR}'
    `);
    expect(afterRejected.rows[0]?.count).toBe(0);

    await expect(createExistingPdfScaffold(database)).resolves.toBe(true);
    await expect(createExistingImageScaffold(database)).resolves.toBe(true);
    const pending = await database.query<{
      floorId: string;
      levelIndex: number;
      status: string;
    }>(`
      select
        floor.id "floorId",
        floor.level_index "levelIndex",
        scaffold.status
      from private.existing_floor_upload_scaffolds scaffold
      join public.floors floor on floor.id = scaffold.floor_id
      order by floor.level_index
    `);
    expect(pending.rows).toEqual([
      { floorId: FLOOR, levelIndex: 7, status: "pending" },
      { floorId: IMAGE_FLOOR, levelIndex: 8, status: "pending" },
    ]);

    await database.exec(`
      insert into storage.objects(bucket_id, name)
      values ('walkthrough-assets', '${SOURCE_PATH}')
    `);
    await expect(
      finalizeExistingPdfScaffold(database, SOURCE_PATH, PREVIEW_PATH),
    ).rejects.toThrow(/objects are missing/i);
    const beforeFinalize = await database.query<{ activeAssetId: string | null }>(`
      select active_asset_id "activeAssetId"
      from public.floors where id = '${FLOOR}'
    `);
    expect(beforeFinalize.rows[0]?.activeAssetId).toBeNull();

    await database.query(`
      select public.rebind_existing_floor_upload_scaffold_path(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}',
        '${REBOUND_SOURCE_PATH}'
      )
    `);
    await database.query(`
      select public.rebind_existing_floor_pdf_preview_path(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${PREVIEW}', '${OWNER}',
        '${REBOUND_PREVIEW_PATH}'
      )
    `);
    await database.exec(`
      insert into storage.objects(bucket_id, name) values
        ('walkthrough-assets', '${REBOUND_SOURCE_PATH}'),
        ('walkthrough-assets', '${REBOUND_PREVIEW_PATH}'),
        ('walkthrough-assets', '${IMAGE_PATH}')
    `);
    await attestPreview(database, REBOUND_PREVIEW_PATH);
    await expect(
      finalizeExistingPdfScaffold(
        database,
        REBOUND_SOURCE_PATH,
        REBOUND_PREVIEW_PATH,
      ),
    ).resolves.toBe(true);
    await expect(
      finalizeExistingPdfScaffold(
        database,
        REBOUND_SOURCE_PATH,
        REBOUND_PREVIEW_PATH,
      ),
    ).resolves.toBe(true);
    await expect(finalizeExistingImageScaffold(database)).resolves.toBe(true);

    const finalized = await database.query<{
      floorId: string;
      activeAssetId: string;
      status: string;
    }>(`
      select
        floor.id "floorId",
        floor.active_asset_id "activeAssetId",
        scaffold.status
      from private.existing_floor_upload_scaffolds scaffold
      join public.floors floor on floor.id = scaffold.floor_id
      order by floor.level_index
    `);
    expect(finalized.rows).toEqual([
      { floorId: FLOOR, activeAssetId: SOURCE, status: "finalized" },
      {
        floorId: IMAGE_FLOOR,
        activeAssetId: IMAGE_SOURCE,
        status: "finalized",
      },
    ]);
  });

  it("cancels only the proven existing-floor upload and is repeat-safe", async () => {
    const database = await deployedDatabase();
    await seedExistingWalkthrough(database, true);
    await createExistingPdfScaffold(database);

    const first = await database.query<{ paths: string[] }>(`
      select public.rollback_existing_floor_upload(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}'
      ) paths
    `);
    expect(first.rows[0]?.paths).toEqual([SOURCE_PATH, PREVIEW_PATH]);
    const second = await database.query<{ paths: string[] }>(`
      select public.rollback_existing_floor_upload(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}'
      ) paths
    `);
    expect(second.rows[0]?.paths).toEqual([SOURCE_PATH, PREVIEW_PATH]);

    const queued = await database.query<{
      cleanupId: string;
      objectNames: string[];
      status: string;
    }>(`
      select cleanup_id "cleanupId", object_names "objectNames", status
      from private.existing_floor_upload_cleanup_outbox
      where floor_id = '${FLOOR}'
      order by created_at, cleanup_id
    `);
    expect(queued.rows).toHaveLength(1);
    expect(queued.rows).toEqual(
      queued.rows.map((row) => ({
        cleanupId: row.cleanupId,
        objectNames: [SOURCE_PATH, PREVIEW_PATH],
        status: "pending",
      })),
    );
    const firstClaim = await database.query<{
      cleanupId: string;
      claimId: string;
    }>(`
      select cleanup_id "cleanupId", claim_id "claimId"
      from public.claim_existing_floor_upload_cleanup_batch(10)
    `);
    const retryClaim = await database.query<{ cleanupId: string }>(`
      select cleanup_id "cleanupId"
      from public.claim_existing_floor_upload_cleanup_batch(10)
    `);
    expect(firstClaim.rows.map((row) => ({ cleanupId: row.cleanupId }))).toEqual(
      queued.rows.map((row) => ({ cleanupId: row.cleanupId })),
    );
    expect(retryClaim.rows).toEqual([]);
    for (const row of firstClaim.rows) {
      await database.query(`
        select public.complete_existing_floor_upload_cleanup(
          '${row.cleanupId}', '${row.claimId}'
        )
      `);
    }
    const afterComplete = await database.query<{ cleanupId: string }>(`
      select cleanup_id "cleanupId"
      from public.claim_existing_floor_upload_cleanup_batch(10)
    `);
    expect(afterComplete.rows).toEqual([]);
    await database.query(`
      select public.rollback_existing_floor_upload(
        '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${OWNER}'
      )
    `);
    const laterRetry = await database.query<{ cleanupId: string }>(`
      select cleanup_id "cleanupId"
      from public.claim_existing_floor_upload_cleanup_batch(10)
    `);
    expect(laterRetry.rows).toEqual([]);

    const preserved = await database.query<{
      walkthroughs: number;
      floors: string[];
      assets: string[];
      status: string;
    }>(`
      select
        (select count(*)::integer from public.walkthroughs) walkthroughs,
        (select array_agg(id order by id) from public.floors) floors,
        (select array_agg(id order by id) from public.floor_assets) assets,
        (
          select status from private.existing_floor_upload_scaffolds
          where floor_id = '${FLOOR}'
        ) status
    `);
    expect(preserved.rows).toEqual([
      {
        walkthroughs: 1,
        floors: [EXISTING_FLOOR],
        assets: [EXISTING_ASSET],
        status: "canceled",
      },
    ]);

    const changedDatabase = await deployedDatabase();
    await seedExistingWalkthrough(changedDatabase);
    await createExistingImageScaffold(changedDatabase);
    await changedDatabase.exec(`
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
        storage_path, original_filename, source_asset_id
      ) values (
        '${GENERAL_JPEG}', '${OWNER}', '${WALKTHROUGH}', '${IMAGE_FLOOR}',
        'unexpected-derivative', 'raster', 'jpeg',
        '${OWNER}/${WALKTHROUGH}/raster/${GENERAL_JPEG}/v1/page-2.jpg',
        'page-2.jpg', '${IMAGE_SOURCE}'
      )
    `);
    const refused = await changedDatabase.query<{ paths: string[] | null }>(`
      select public.rollback_existing_floor_upload(
        '${WALKTHROUGH}', '${IMAGE_FLOOR}', '${IMAGE_SOURCE}', '${OWNER}'
      ) paths
    `);
    expect(refused.rows[0]?.paths).toBeNull();
    const changedFloor = await changedDatabase.query<{ count: number }>(`
      select count(*)::integer count
      from public.floors where id = '${IMAGE_FLOOR}'
    `);
    expect(changedFloor.rows[0]?.count).toBe(1);
  });

  it("durably queues only unreferenced replaced preview objects", async () => {
    const database = await deployedDatabase();
    await expect(
      database.query(`
        select public.enqueue_pdf_preview_object_cleanup('${PREVIEW_PATH}')
      `),
    ).resolves.toBeDefined();
    const firstClaim = await database.query<{
      cleanupId: string;
      claimId: string;
      objectNames: string[];
    }>(`
      select cleanup_id "cleanupId", claim_id "claimId", object_names "objectNames"
      from public.claim_pdf_preview_object_cleanup_batch(10)
    `);
    expect(firstClaim.rows.map(({ cleanupId, objectNames }) => ({ cleanupId, objectNames }))).toEqual([
      { cleanupId: PREVIEW_PATH, objectNames: [PREVIEW_PATH] },
    ]);
    await database.query(`
      select public.complete_pdf_preview_object_cleanup(
        '${PREVIEW_PATH}', '${firstClaim.rows[0]?.claimId}'
      )
    `);
    const afterComplete = await database.query(`
      select * from public.claim_pdf_preview_object_cleanup_batch(10)
    `);
    expect(afterComplete.rows).toEqual([]);

    await seedExistingWalkthrough(database, true);
    await createExistingPdfScaffold(database);
    await database.exec(`
      insert into storage.objects(bucket_id, name) values
        ('walkthrough-assets', '${SOURCE_PATH}'),
        ('walkthrough-assets', '${PREVIEW_PATH}')
    `);
    await attestPreview(database, PREVIEW_PATH);
    await finalizeExistingPdfScaffold(database, SOURCE_PATH, PREVIEW_PATH);
    await expect(
      database.query(`
        select public.enqueue_pdf_preview_object_cleanup('${PREVIEW_PATH}')
      `),
    ).rejects.toThrow(/still referenced/i);
  });

  it.each([
    {
      table: "existing_floor_upload_cleanup_outbox",
      idColumn: "cleanup_id",
      claim: "claim_existing_floor_upload_cleanup_batch",
      complete: "complete_existing_floor_upload_cleanup",
      firstId: "aaaaaaaa-2222-4222-8222-222222222222",
      secondId: "bbbbbbbb-2222-4222-8222-222222222222",
    },
    {
      table: "pdf_preview_object_cleanup_outbox",
      idColumn: "storage_path",
      claim: "claim_pdf_preview_object_cleanup_batch",
      complete: "complete_pdf_preview_object_cleanup",
      firstId: "oldest-preview.jpg",
      secondId: "later-preview.jpg",
    },
  ])("leases, backs off, and fairly claims $table jobs", async ({
    table,
    idColumn,
    claim,
    complete,
    firstId,
    secondId,
  }) => {
    const database = await deployedDatabase();
    if (table === "existing_floor_upload_cleanup_outbox") {
      await database.exec(`
        insert into private.${table}(
          cleanup_id, floor_id, walkthrough_id, owner_id, object_names, created_at
        ) values
          ('${firstId}', '${FLOOR}', '${WALKTHROUGH}', '${OWNER}', array['oldest.pdf'], now() - interval '2 minutes'),
          ('${secondId}', '${EXISTING_FLOOR}', '${WALKTHROUGH}', '${OWNER}', array['later.pdf'], now() - interval '1 minute')
      `);
    } else {
      await database.exec(`
        insert into private.${table}(storage_path, created_at) values
          ('${firstId}', now() - interval '2 minutes'),
          ('${secondId}', now() - interval '1 minute')
      `);
    }

    const first = await database.query<{ cleanupId: string; claimId: string }>(`
      select cleanup_id "cleanupId", claim_id "claimId" from public.${claim}(1)
    `);
    expect(first.rows[0]?.cleanupId).toBe(firstId);
    expect(first.rows[0]?.claimId).toMatch(/^[0-9a-f-]{36}$/i);
    const concurrent = await database.query(`select * from public.${claim}(1)`);
    expect(concurrent.rows).toHaveLength(1);
    expect((concurrent.rows[0] as { cleanup_id: string }).cleanup_id).toBe(secondId);

    await database.exec(`
      update private.${table}
      set claim_id = null, lease_expires_at = null,
          next_attempt_at = now() - interval '1 second'
      where ${idColumn} = '${firstId}'
    `);
    const retry = await database.query<{ cleanupId: string; claimId: string }>(`
      select cleanup_id "cleanupId", claim_id "claimId" from public.${claim}(1)
    `);
    expect(retry.rows[0]?.cleanupId).toBe(firstId);
    expect(retry.rows[0]?.claimId).not.toBe(first.rows[0]?.claimId);
    const staleComplete = await database.query<{ completed: boolean }>(`
      select public.${complete}('${firstId}', '${first.rows[0]?.claimId}') completed
    `);
    expect(staleComplete.rows[0]?.completed).toBe(false);
  });
});

async function deployedDatabase() {
  const database = await databaseBeforeMigration();
  await database.exec(migrationSql);
  await database.exec(attestationVersionTokenSql);
  await database.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${OUTSIDER}')
  `);
  return database;
}

async function databaseBeforeMigration() {
  const database = new PGlite();
  databases.push(database);
  await database.exec(baseSql);
  await database.exec(annotationSql);
  await database.exec(uploadBaselineSql);
  return database;
}

async function createPdfScaffold(
  database: PGlite,
  preview: { width?: number; height?: number } = {},
) {
  const result = await database.query<{ result: boolean }>(`
    select public.create_walkthrough_pdf_upload_scaffold(
      '${WALKTHROUGH}',
      '${FLOOR}',
      '${SOURCE}',
      '${OWNER}',
      null,
      'walkthrough-client',
      'floor-client',
      'source-client',
      'Test PDF',
      'pdf',
      '${SOURCE_PATH}',
      'floor.pdf',
      '${PREVIEW}',
      'preview-client',
      '${PREVIEW_PATH}',
      ${preview.width ?? 800},
      ${preview.height ?? 1000}
    ) result
  `);
  return result.rows[0]?.result ?? false;
}

async function finalizePdfScaffold(database: PGlite, previewPath: string) {
  const result = await database.query<{ result: boolean }>(`
    select public.finalize_walkthrough_pdf_upload_scaffold(
      '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${PREVIEW}', '${OWNER}',
      '${SOURCE_PATH}', '${previewPath}'
    ) result
  `);
  return result.rows[0]?.result ?? false;
}

async function attestPreview(database: PGlite, previewPath: string) {
  const result = await database.query<{ result: boolean }>(`
    select public.attest_pdf_first_page_preview(
      '${PREVIEW}', '${SOURCE}', '${previewPath}', 800, 1000, 50,
      '${"a".repeat(64)}',
      (
        select id from storage.objects
        where bucket_id = 'walkthrough-assets' and name = '${previewPath}'
      ),
      (
        select updated_at from storage.objects
        where bucket_id = 'walkthrough-assets' and name = '${previewPath}'
      ),
      (
        select metadata from storage.objects
        where bucket_id = 'walkthrough-assets' and name = '${previewPath}'
      )
    ) result
  `);
  return result.rows[0]?.result ?? false;
}

async function activatePreviewEnforcement(database: PGlite) {
  const result = await database.query<{ result: boolean }>(`
    select public.activate_pdf_first_page_preview_enforcement() result
  `);
  return result.rows[0]?.result ?? false;
}

async function insertPdfRasterDerivative(database: PGlite) {
  await database.exec(`
    insert into public.floor_assets(
      id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
      storage_path, original_filename, source_asset_id
    ) values (
      '${SECOND_PREVIEW}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}',
      'pdf-raster', 'raster', 'pdf',
      '${OWNER}/${WALKTHROUGH}/raster/${SECOND_PREVIEW}/v1/editable.pdf',
      'editable.pdf', '${SOURCE}'
    )
  `);
}

async function insertGeneralJpegRasterDerivative(database: PGlite) {
  await database.exec(`
    insert into public.floor_assets(
      id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
      storage_path, original_filename, width, height, source_asset_id
    ) values (
      '${GENERAL_JPEG}', '${OWNER}', '${WALKTHROUGH}', '${FLOOR}',
      'general-jpeg-raster', 'raster', 'jpeg',
      '${OWNER}/${WALKTHROUGH}/raster/${GENERAL_JPEG}/v1/page-2.jpg',
      'page-2.jpg', 800, 1000, '${SOURCE}'
    )
  `);
}

async function seedExistingWalkthrough(
  database: PGlite,
  withEstablishedFloor = false,
) {
  await database.exec(`
    insert into public.walkthroughs(
      id, owner_id, client_id, name, status
    ) values (
      '${WALKTHROUGH}', '${OWNER}', 'existing-walkthrough',
      'Existing walkthrough', 'field-ready'
    )
  `);
  if (!withEstablishedFloor) return;

  await database.exec(`
    insert into public.floors(
      id, owner_id, walkthrough_id, client_id, name, level_index,
      active_asset_id
    ) values (
      '${EXISTING_FLOOR}', '${OWNER}', '${WALKTHROUGH}', 'existing-floor',
      'Established floor', 0, null
    );
    insert into public.floor_assets(
      id, owner_id, walkthrough_id, floor_id, client_id, kind, format,
      storage_path, original_filename
    ) values (
      '${EXISTING_ASSET}', '${OWNER}', '${WALKTHROUGH}', '${EXISTING_FLOOR}',
      'existing-asset', 'source', 'png',
      '${OWNER}/${WALKTHROUGH}/source/${EXISTING_ASSET}/v1/floor.png',
      'established.png'
    );
    update public.floors set active_asset_id = '${EXISTING_ASSET}'
    where id = '${EXISTING_FLOOR}'
  `);
}

async function createExistingPdfScaffold(
  database: PGlite,
  options: { actorId?: string; width?: number } = {},
) {
  const result = await database.query<{ result: boolean }>(`
    select public.create_existing_floor_pdf_upload_scaffold(
      '${WALKTHROUGH}',
      '${FLOOR}',
      '${SOURCE}',
      '${options.actorId ?? OWNER}',
      'existing-pdf-floor',
      'existing-pdf-source',
      'New PDF floor',
      7,
      '${SOURCE_PATH}',
      'floor.pdf',
      '${PREVIEW}',
      'existing-pdf-preview',
      '${PREVIEW_PATH}',
      ${options.width ?? 800},
      1000
    ) result
  `);
  return result.rows[0]?.result ?? false;
}

async function createExistingImageScaffold(database: PGlite) {
  const result = await database.query<{ result: boolean }>(`
    select public.create_existing_floor_upload_scaffold(
      '${WALKTHROUGH}',
      '${IMAGE_FLOOR}',
      '${IMAGE_SOURCE}',
      '${OWNER}',
      'existing-image-floor',
      'existing-image-source',
      'New image floor',
      8,
      'png',
      '${IMAGE_PATH}',
      'floor.png'
    ) result
  `);
  return result.rows[0]?.result ?? false;
}

async function finalizeExistingPdfScaffold(
  database: PGlite,
  sourcePath: string,
  previewPath: string,
) {
  const result = await database.query<{ result: boolean }>(`
    select public.finalize_existing_floor_pdf_upload_scaffold(
      '${WALKTHROUGH}', '${FLOOR}', '${SOURCE}', '${PREVIEW}', '${OWNER}',
      '${sourcePath}', '${previewPath}'
    ) result
  `);
  return result.rows[0]?.result ?? false;
}

async function finalizeExistingImageScaffold(database: PGlite) {
  const result = await database.query<{ result: boolean }>(`
    select public.finalize_existing_floor_upload_scaffold(
      '${WALKTHROUGH}', '${IMAGE_FLOOR}', '${IMAGE_SOURCE}', '${OWNER}',
      '${IMAGE_PATH}'
    ) result
  `);
  return result.rows[0]?.result ?? false;
}
