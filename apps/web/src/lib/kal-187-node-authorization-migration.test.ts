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

    expect(sql).toContain("private.node_storage_objects");
    expect(sql).toContain("unique (bucket_id, storage_path)");
    expect(validator).toContain("p_owner_id::text || '/walkthroughs/'");
    expect(validator).toContain("p_source_id::text");
    expect(validator).toContain("p_node_id::text");
    expect(trigger).toContain("Storage path is immutable");
    expect(trigger).toContain("Storage source identity is immutable");
    expect(trigger).toContain("for update");
    expect(trigger).toContain("private.enqueue_node_storage_cleanup");
    expect(sql).toContain("guard_note_storage_source");
    expect(sql).toContain("guard_media_storage_source");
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

    expect(sql).toContain("private.storage_path_has_active_reference");
    expect(enqueue).toContain("Storage path is still active");
    expect(enqueue).toContain("for update");
    expect(claim).toContain("not private.storage_path_has_active_reference");
    expect(claim).toContain("for update of q skip locked");
    expect(sql).toContain("walkthrough_assets_owner_insert");
    expect(sql).toContain("private.current_user_can_insert_walkthrough_object");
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

  it("backfills duplicates deterministically and exposes atomic auth-derived note upserts", () => {
    const sql = expandSql();
    const nodeUpsert = functionSql(sql, "public.upsert_node_note");
    const walkthroughUpsert = functionSql(
      sql,
      "public.upsert_walkthrough_note",
    );

    expect(sql).toContain("row_number() over");
    expect(sql).toContain("order by n.updated_at desc, n.id desc");
    expect(sql).toContain("notes_one_active_node_note_per_author_idx");
    expect(sql).toContain("notes_one_active_walkthrough_note_per_author_idx");
    for (const rpc of [nodeUpsert, walkthroughUpsert]) {
      expect(rpc).toContain("v_actor_id := (select auth.uid())");
      expect(rpc).toContain("on conflict");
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
  });
});
