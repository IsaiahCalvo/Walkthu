import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

function latestOwnerInsertPolicySql(): string {
  const migrationsDir = join(repoRoot, "supabase/migrations");
  const sql = readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => readFileSync(join(migrationsDir, name), "utf8"))
    .join("\n");

  const marker = "create policy walkthrough_assets_owner_insert";
  const start = sql.lastIndexOf(marker);
  expect(start).toBeGreaterThanOrEqual(0);

  const end = sql.indexOf(";", start);
  expect(end).toBeGreaterThan(start);
  return sql.slice(start, end + 1);
}

describe("walkthrough-assets storage insert policy", () => {
  it("keeps signed-upload URL creation compatible by not requiring final object metadata at policy-check time", () => {
    const policy = latestOwnerInsertPolicySql();

    expect(policy).toContain("bucket_id = 'walkthrough-assets'");
    expect(policy).toContain(
      "(storage.foldername(name))[1] = (select auth.uid())::text",
    );
    expect(policy).not.toContain("metadata->>'size'");
  });

  it("allows exact collaborator upserts without reopening server-only audio namespaces", () => {
    const policy = latestOwnerInsertPolicySql();

    expect(policy).toContain(
      "private.current_user_can_write_walkthrough_storage_object(name)",
    );
    expect(policy).toContain("'recording-uploads'");
    expect(policy).toContain("'recordings'");
  });
});
