import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

function latestSql(directory: string, suffix: string): string {
  const file = readdirSync(join(repoRoot, directory))
    .filter((name) => name.endsWith(suffix))
    .sort()
    .at(-1);

  expect(file).toBeDefined();
  return readFileSync(join(repoRoot, directory, file!), "utf8");
}

function expandSql(): string {
  return latestSql(
    "supabase/migrations",
    "_kal_187_node_authorization_expand.sql",
  );
}

function enforceSql(): string {
  return latestSql(
    "supabase/contract",
    "_kal_187_node_authorization_enforce.sql",
  );
}

function rollbackSql(): string {
  return latestSql(
    "supabase/contract/rollback",
    "_kal_187_node_authorization_relax.sql",
  );
}

function functionSql(sql: string, name: string): string {
  const marker = `create or replace function ${name}`;
  const start = sql.indexOf(marker);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf("\n$$;", start);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end + 4);
}

describe("KAL-187 node authorization rollout", () => {
  it("keeps expand, code, enforcement, and rollback as explicit phases", () => {
    const expand = expandSql();
    const enforce = enforceSql();
    const rollback = rollbackSql();

    expect(expand).toContain("expand phase");
    expect(expand).toContain("legacy-compatible direct tombstone");
    expect(expand).toContain("public.delete_node_with_cleanup");
    expect(enforce).toContain("node deletion must use the cleanup boundary");
    expect(enforce).toContain("revoke delete on public.notes");
    expect(enforce).toContain("revoke delete on public.media_assets");
    expect(enforce).toContain("revoke delete on public.note_links");
    expect(enforce).toContain("revoke delete on public.audio_ranges");
    expect(rollback).toContain("legacy-compatible direct tombstone");
    expect(rollback).toContain("grant delete on public.notes");
  });

  it("removes the organization creator fallback from walkthrough writes", () => {
    const helper = functionSql(
      expandSql(),
      "private.user_can_write_walkthrough",
    );

    expect(helper).toContain("w.organization_id is null");
    expect(helper).toContain("w.owner_id = p_user_id");
    expect(helper).toContain("m.status = 'active'");
    expect(helper).toContain("m.user_id = p_user_id");
    expect(helper).not.toMatch(
      /w\.owner_id = p_user_id\s+or\s+\(\s*w\.organization_id is not null/,
    );
  });

  it("derives node ownership and tenant in both RPC signatures", () => {
    const sql = expandSql();
    const rpc = functionSql(sql, "public.create_node_with_auto_name");

    expect(rpc).toContain("v_actor_id := (select auth.uid())");
    expect(rpc).toContain("private.current_user_can_write_walkthrough");
    expect(rpc).toContain("f.walkthrough_id = p_walkthrough_id");
    expect(rpc).toContain("f.deleted_at is null");
    expect(rpc).toContain(
      "f.organization_id is not distinct from v_organization_id",
    );
    expect(rpc).toContain("nt.organization_id = v_organization_id");
    expect(rpc).toContain("nt.owner_id = v_actor_id");
    expect(rpc).toContain("set search_path = ''");
    expect(rpc).not.toContain("p_owner_id");
    expect(sql).toContain("p_owner_id is distinct from (select auth.uid())");
  });

  it("registers only immutable, canonical node-owned Storage paths", () => {
    const sql = expandSql();
    const validator = functionSql(
      sql,
      "private.is_canonical_node_storage_path",
    );
    const trigger = functionSql(sql, "private.guard_node_storage_source");
    const reverseGuard = functionSql(
      sql,
      "private.guard_reserved_node_storage_path",
    );

    expect(sql).toContain("private.node_storage_objects");
    expect(sql).toContain("unique (bucket_id, storage_path)");
    expect(validator).toContain("p_owner_id::text || '/walkthroughs/'");
    expect(validator).toContain("p_source_id::text");
    expect(validator).toContain("p_node_id::text");
    expect(trigger).toContain("Storage path is immutable");
    expect(trigger).toContain("Storage source identity is immutable");
    expect(trigger).toContain("for update");
    expect(trigger).toContain("private.enqueue_node_storage_cleanup");
    expect(trigger).toContain("private.lock_walkthrough_storage_path");
    expect(trigger).toContain("private.storage_path_has_active_reference");
    expect(reverseGuard).toContain("private.lock_walkthrough_storage_path");
    expect(sql).toContain("guard_note_storage_source");
    expect(sql).toContain("guard_media_storage_source");
  });

  it("holds source and document-index tables locked through guard installation", () => {
    const sql = expandSql();
    const lock = sql.indexOf("lock table public.audio_ranges");
    const registryBackfill = sql.indexOf(
      "insert into private.node_storage_objects",
    );
    const storageGuard = sql.indexOf("create trigger guard_note_storage_source");
    const uniqueness = sql.indexOf(
      "create unique index notes_one_active_web_node_document_per_author_idx",
    );

    expect(lock).toBeGreaterThanOrEqual(0);
    expect(lock).toBeLessThan(registryBackfill);
    expect(registryBackfill).toBeLessThan(storageGuard);
    expect(storageGuard).toBeLessThan(uniqueness);
    expect(sql.slice(lock, registryBackfill)).toContain(
      "in share row exclusive mode",
    );
    for (const table of [
      "public.audio_recordings",
      "public.floor_assets",
      "public.media_assets",
      "public.movement_paths",
      "public.node_types",
      "public.notes",
      "public.transcripts",
      "public.tts_assets",
      "storage.objects",
    ]) {
      expect(sql.slice(lock, registryBackfill)).toContain(table);
    }
  });

  it("refuses shared active paths before the service role can claim them", () => {
    const sql = expandSql();
    const enqueue = functionSql(
      sql,
      "private.enqueue_node_storage_cleanup",
    );
    const claim = functionSql(
      sql,
      "public.claim_node_storage_cleanup_jobs",
    );
    const uploadGuard = functionSql(
      sql,
      "private.current_user_can_insert_walkthrough_object",
    );

    expect(sql).toContain("private.storage_path_has_active_reference");
    expect(
      functionSql(sql, "private.storage_path_has_active_reference"),
    ).toContain("volatile");
    expect(enqueue).toContain("Storage path is still active");
    expect(enqueue).toContain("for update");
    expect(claim).toContain("not private.storage_path_has_active_reference");
    expect(claim).toContain("for update of q skip locked");
    expect(claim).toContain("coalesce(o.bucket_id, q.bucket_id)");
    expect(sql).toContain("private.enqueue_parent_storage_cleanup");
    expect(sql).toContain("manifest_source_table");
    expect(sql).toContain("manifest_owner_id");
    expect(sql).toContain("walkthrough_assets_owner_insert");
    expect(sql).toContain("private.current_user_can_insert_walkthrough_object");
    expect(uploadGuard).toContain("private.lock_walkthrough_storage_path");
    expect(uploadGuard).toContain("private.node_storage_cleanup_jobs");
    expect(sql).toContain("private.guard_reserved_node_storage_path");
    expect(sql).toContain(
      "Storage path is reserved for a note or media source",
    );
    for (const table of [
      "floor_assets",
      "audio_recordings",
      "transcripts",
      "movement_paths",
      "tts_assets",
      "node_types",
    ]) {
      expect(sql).toContain(
        `guard_reserved_node_storage_path on public.${table}`,
      );
    }
  });

  it("locks and tombstones every node-dependent row before returning cleanup jobs", () => {
    const rpc = functionSql(expandSql(), "private.tombstone_node_dependents");

    expect(rpc).toContain("for update");
    for (const table of [
      "public.note_links",
      "public.audio_ranges",
      "public.notes",
      "public.media_assets",
    ]) {
      expect(rpc).toContain(table);
      expect(rpc).toContain(`update ${table}`);
    }
    expect(rpc).toContain("order by");
  });

  it("routes direct and cascading parent deletes through a trusted cleanup context", () => {
    const sql = expandSql();
    const parentGuard = functionSql(
      sql,
      "private.prepare_parent_hard_delete",
    );
    const nodeGuard = functionSql(sql, "private.guard_node_hard_delete");

    expect(sql).toContain("private.parent_deletion_context");
    expect(sql).toContain("private.user_can_manage_walkthrough");
    expect(parentGuard).toContain("private.prepare_parent_content_deletion");
    expect(parentGuard).toContain("parent deletion unavailable");
    expect(parentGuard).toContain("private.current_deletion_actor_id");
    expect(parentGuard).not.toContain("if v_actor_id is null then");
    expect(nodeGuard).toContain("private.in_parent_deletion_context");
    expect(nodeGuard).toContain("node hard delete must use a parent boundary");
    expect(nodeGuard).toContain("private.current_deletion_actor_id");
    expect(nodeGuard).not.toContain("if v_actor_id is null then");
    expect(sql).toContain(
      "create trigger prepare_walkthrough_hard_delete",
    );
    expect(sql).toContain("create trigger prepare_floor_hard_delete");
    expect(sql).toContain("create trigger guard_node_hard_delete");
    expect(sql).toContain("public.delete_walkthroughs_with_cleanup");
    expect(sql).toContain("public.delete_floor_with_cleanup");

    const enforce = enforceSql();
    const rollback = rollbackSql();
    expect(enforce).toContain("revoke delete on public.walkthroughs");
    expect(enforce).toContain("revoke delete on public.floors");
    expect(rollback).toContain("grant delete on public.walkthroughs");
    expect(rollback).toContain("grant delete on public.floors");
  });

  it("enforces tenant and parent identity for all node-dependent tables", () => {
    const sql = expandSql();

    for (const trigger of [
      "enforce_node_tenant_integrity",
      "enforce_note_tenant_integrity",
      "enforce_media_asset_tenant_integrity",
      "enforce_note_link_tenant_integrity",
      "enforce_audio_range_tenant_integrity",
      "enforce_annotation_tenant_integrity",
    ]) {
      expect(sql).toContain(`create trigger ${trigger}`);
    }
    expect(sql).toContain("new.owner_id is distinct from old.owner_id");
    expect(sql).toContain(
      "new.walkthrough_id is distinct from old.walkthrough_id",
    );
    expect(sql).toContain("m.status = 'active'");
    expect(sql).toContain(
      "private.in_node_deletion_context(v_note_node_id, v_actor_id)",
    );
    expect(sql).toContain(
      "private.in_node_deletion_context(v_media_node_id, v_actor_id)",
    );
  });

  it("keeps legacy note blocks while scoping atomic web-document upserts", () => {
    const sql = expandSql();
    const nodeUpsert = functionSql(sql, "public.upsert_node_note");
    const walkthroughUpsert = functionSql(
      sql,
      "public.upsert_walkthrough_note",
    );

    expect(sql).toContain("add column document_kind text");
    expect(sql).not.toContain("row_number() over");
    expect(sql).toContain(
      "notes_one_active_web_node_document_per_author_idx",
    );
    expect(sql).toContain(
      "notes_one_active_web_walkthrough_document_per_author_idx",
    );
    expect(sql).toContain("document_kind = 'web_editor'");
    for (const rpc of [nodeUpsert, walkthroughUpsert]) {
      expect(rpc).toContain("v_actor_id := (select auth.uid())");
      expect(rpc).toContain("on conflict");
      expect(rpc).toContain("document_kind");
      expect(rpc).toContain("'web_editor'");
      expect(rpc).toContain("do update set");
      expect(rpc).toContain("returning n.updated_at");
    }
  });

  it("keeps cleanup queue functions least-privileged and retryable", () => {
    const sql = expandSql();
    const claim = functionSql(
      sql,
      "public.claim_node_storage_cleanup_jobs",
    );

    expect(claim).toContain("lease_expires_at");
    expect(sql).toContain("node_storage_cleanup_jobs_processing_lease_idx");
    expect(sql).toMatch(/least\(greatest\(q\.attempts, 1\), 12\)/);
    expect(sql).toContain(
      "grant execute on function public.claim_node_storage_cleanup_jobs",
    );
    expect(sql).toContain("to service_role");
    expect(sql).toContain(
      "revoke all on function public.claim_node_storage_cleanup_jobs",
    );
    expect(sql).toContain("from public, anon, authenticated");
    expect(sql).toContain("node_storage_cleanup_jobs_manifest_path_key");
  });
});
