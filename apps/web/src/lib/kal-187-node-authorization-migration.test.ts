import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

function migrationSql(): string {
  const migrationsDir = join(repoRoot, "supabase/migrations");
  const migration = readdirSync(migrationsDir)
    .filter((name) => name.endsWith("_kal_187_node_authorization_and_cleanup.sql"))
    .sort()
    .at(-1);

  expect(migration).toBeDefined();
  return readFileSync(join(migrationsDir, migration!), "utf8");
}

function functionSql(sql: string, name: string): string {
  const marker = `create or replace function ${name}`;
  const start = sql.indexOf(marker);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf("\n$$;", start);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end + 4);
}

describe("KAL-187 node authorization migration", () => {
  it("removes the organization creator fallback from walkthrough write access", () => {
    const helper = functionSql(
      migrationSql(),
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

  it("derives node ownership and tenant inside the replacement RPC", () => {
    const rpc = functionSql(migrationSql(), "public.create_node_with_auto_name");

    expect(rpc).toContain("v_actor_id := (select auth.uid())");
    expect(rpc).toContain("private.current_user_can_write_walkthrough");
    expect(rpc).toContain("f.walkthrough_id = p_walkthrough_id");
    expect(rpc).toContain("f.deleted_at is null");
    expect(rpc).toContain(
      "f.organization_id is not distinct from v_organization_id",
    );
    expect(rpc).toContain("nt.organization_id = v_organization_id");
    expect(rpc).toContain("nt.organization_id is null");
    expect(rpc).toContain("nt.owner_id = v_actor_id");
    expect(rpc).toContain("set search_path = ''");
    expect(rpc).not.toContain("p_owner_id");
  });

  it("keeps the legacy RPC signature only as an actor-validating wrapper", () => {
    const sql = migrationSql();

    expect(sql).toContain("p_owner_id uuid");
    expect(sql).toContain("p_owner_id is distinct from (select auth.uid())");
    expect(sql).toContain("select * from public.create_node_with_auto_name(");
  });

  it("enforces canonical mutable-child identity and parent references", () => {
    const sql = migrationSql();

    expect(sql).toContain("create trigger enforce_node_tenant_integrity");
    expect(sql).toContain("create trigger enforce_note_tenant_integrity");
    expect(sql).toContain("create trigger enforce_annotation_tenant_integrity");
    expect(sql).toContain("new.owner_id is distinct from old.owner_id");
    expect(sql).toContain("new.walkthrough_id is distinct from old.walkthrough_id");
    expect(sql).toContain("new.organization_id is distinct from v_organization_id");
    expect(sql).toContain(
      "f.organization_id is not distinct from v_organization_id",
    );
  });

  it("reinstalls authenticated child policies on the auth-derived parent check", () => {
    const sql = migrationSql();

    for (const table of ["nodes", "notes", "annotations"]) {
      expect(sql).toContain(
        `create policy ${table}_owner_or_org_all on public.${table}`,
      );
    }
    expect(
      sql.match(
        /private\.current_user_can_write_walkthrough\(walkthrough_id\)/g,
      ),
    ).toHaveLength(6);
  });

  it("deletes every node-dependent row and queues exact storage paths atomically", () => {
    const rpc = functionSql(migrationSql(), "public.delete_node_with_cleanup");

    expect(rpc).toContain("for update");
    expect(rpc).toContain("private.node_storage_cleanup_jobs");
    expect(rpc).toContain("n.drawing_path");
    expect(rpc).toContain("m.storage_path");
    expect(rpc).toContain("n.owner_id::text || '/walkthroughs/'");
    expect(rpc).toContain("m.owner_id::text || '/walkthroughs/'");
    expect(rpc).toContain("v_node.walkthrough_id::text");
    expect(rpc).toContain("invalid node Storage path");
    expect(rpc).toContain(
      "on conflict on constraint node_storage_cleanup_jobs_source_path_key",
    );
    for (const table of [
      "public.note_links",
      "public.audio_ranges",
      "public.notes",
      "public.media_assets",
      "public.nodes",
    ]) {
      expect(rpc).toContain(`update ${table}`);
    }
  });

  it("prevents browser tombstones from bypassing transactional cleanup", () => {
    const sql = migrationSql();
    const trigger = functionSql(
      sql,
      "private.enforce_node_tenant_integrity",
    );

    expect(sql).toContain("private.node_deletion_context");
    expect(trigger).toContain("node deletion must use the cleanup boundary");
    expect(trigger).toContain("txid_current()");
    expect(sql).toContain(
      "revoke delete on public.nodes from public, anon, authenticated",
    );
  });

  it("exposes retryable cleanup claims only to the service role", () => {
    const sql = migrationSql();
    const claim = functionSql(
      sql,
      "public.claim_node_storage_cleanup_jobs",
    );

    expect(claim).toContain("for update skip locked");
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
