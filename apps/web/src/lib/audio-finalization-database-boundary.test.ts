import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260712023000_server_validated_audio_finalization.sql",
  ),
  "utf8",
);

describe("server-validated audio database boundary", () => {
  it("blocks direct authenticated storage_path attachment", () => {
    expect(migration).toContain(
      "create trigger enforce_server_validated_audio_storage_path",
    );
    expect(migration).toContain(
      "before insert or update on public.audio_recordings",
    );
    expect(migration).toContain(
      "coalesce((select auth.role()), '') <> 'service_role'",
    );
    expect(migration).toContain(
      "session_user not in ('postgres', 'supabase_admin')",
    );
    expect(migration).not.toContain("current_user not in");
    expect(migration).toContain("using errcode = '42501'");
    expect(migration).toContain(
      "new.walkthrough_id is distinct from old.walkthrough_id",
    );
    expect(migration).toContain("new.owner_id is distinct from old.owner_id");
    expect(migration).toContain(
      "new.duration_ms is distinct from old.duration_ms",
    );
    expect(migration).toContain(
      "from public, anon, authenticated",
    );
  });

  it("keeps owner-scoped staging while making canonical audio immutable", () => {
    expect(migration).toContain(
      "(storage.foldername(name))[1] = (select auth.uid())::text",
    );
    expect(migration).toContain(
      "coalesce((storage.foldername(name))[4], '') <> 'recordings'",
    );
    expect(migration).toContain(
      "not in ('recording-uploads', 'recordings')",
    );
    expect(migration).not.toContain("storage.buckets");
  });
});
