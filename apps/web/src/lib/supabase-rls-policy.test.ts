import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

function migrationSql(): string {
  const migrationsDir = join(repoRoot, "supabase/migrations");
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => readFileSync(join(migrationsDir, name), "utf8"))
    .join("\n");
}

function latestPolicySql(policyName: string): string {
  const sql = migrationSql();
  const marker = `create policy ${policyName}`;
  const start = sql.lastIndexOf(marker);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = sql.indexOf(";", start);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end + 1);
}

describe("Supabase RLS policies", () => {
  it("does not call ungranted ownership helpers from walkthrough shared-select policy", () => {
    const policy = latestPolicySql("walkthroughs_shared_select");

    expect(policy).toContain(
      "private.current_user_has_active_walkthrough_share(id)",
    );
    expect(policy).not.toContain("private.user_owns_walkthrough");
  });

  it("canonicalizes floor asset paths when storage creates decoded object names", () => {
    const sql = migrationSql();

    expect(sql).toContain(
      "create trigger canonicalize_floor_asset_storage_path",
    );
    expect(sql).toContain("after insert or update of name on storage.objects");
    expect(sql).toContain("set storage_path = new.name");
  });
});
