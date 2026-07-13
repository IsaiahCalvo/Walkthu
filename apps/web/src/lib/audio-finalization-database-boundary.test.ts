import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const contractMigration = readFileSync(
  join(
    repoRoot,
    "supabase/contract/20260712023000_server_validated_audio_finalization.sql",
  ),
  "utf8",
);
const reservationMigration = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260712022000_audio_upload_quota_reservations.sql",
  ),
  "utf8",
);
const sessionHistoryMigration = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260501024707_audio_recordings_allow_session_history.sql",
  ),
  "utf8",
);
const operationalGuardrails = readFileSync(
  join(repoRoot, "docs/operational-guardrails.md"),
  "utf8",
);

describe("server-validated audio database boundary", () => {
  it("keeps contract SQL out of the automatically applied expand migrations", () => {
    expect(
      readdirSync(join(repoRoot, "supabase/migrations")),
    ).not.toContain("20260712023000_server_validated_audio_finalization.sql");
    expect(contractMigration).toContain("set enforce_reservations = true");
  });
  it("blocks direct authenticated storage_path attachment", () => {
    expect(contractMigration).toContain(
      "create trigger enforce_server_validated_audio_storage_path",
    );
    expect(contractMigration).toContain(
      "before insert or update on public.audio_recordings",
    );
    expect(contractMigration).toContain(
      "coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'",
    );
    expect(contractMigration).toContain(
      "session_user not in ('postgres', 'supabase_admin')",
    );
    expect(contractMigration).not.toContain("current_user not in");
    expect(contractMigration).not.toContain("auth.role()");
    expect(contractMigration).toContain("using errcode = '42501'");
    expect(contractMigration).toContain(
      "new.walkthrough_id is distinct from old.walkthrough_id",
    );
    expect(contractMigration).toContain("new.owner_id is distinct from old.owner_id");
    expect(contractMigration).toContain(
      "new.duration_ms is distinct from old.duration_ms",
    );
    expect(contractMigration).toContain(
      "from public, anon, authenticated",
    );
  });

  it("blocks ordinary authenticated inserts and deletes in both audio namespaces", () => {
    expect(contractMigration).toContain(
      "(storage.foldername(name))[1] = (select auth.uid())::text",
    );
    expect(contractMigration).toContain(
      "'recording-uploads' = any (storage.foldername(name))",
    );
    expect(contractMigration).toContain(
      "'recordings' = any (storage.foldername(name))",
    );
    expect(
      contractMigration.match(
        /'recording-uploads' = any \(storage\.foldername\(name\)\)/g,
      ),
    ).toHaveLength(2);
    expect(contractMigration).not.toContain("storage.buckets");
  });

  it("serializes worst-case capacity and leases finalization before cleanup", () => {
    expect(reservationMigration).toContain("create table if not exists public.audio_upload_reservations");
    expect(reservationMigration).toContain("pg_advisory_xact_lock");
    expect(reservationMigration).toContain("'audio-org:' || p_organization_id::text");
    expect(reservationMigration).toContain("w.organization_id = p_organization_id");
    expect(reservationMigration).toContain("sum(r.reserved_bytes)");
    expect(reservationMigration).toContain("v_used_bytes + v_other_reserved_bytes + p_reserved_bytes");
    expect(reservationMigration).toContain("for update skip locked");
    expect(reservationMigration).toContain("p_reserved_bytes > 104857600");
    expect(reservationMigration).toContain("status = 'finalizing'");
    expect(reservationMigration).toContain("interval '5 minutes'");
    expect(reservationMigration).toContain("interval '26 hours'");
    expect(reservationMigration).toContain(
      "release_audio_upload_reservation_claim",
    );
    expect(reservationMigration).toContain("'cleanup_pending'::text");
    expect(reservationMigration).toContain("grant execute on function public.reserve_audio_upload_quota");
    expect(reservationMigration).toContain(
      ") from public, anon, authenticated;",
    );
    expect(reservationMigration).toContain("to service_role");
  });

  it("keeps retained bytes attributed to their durable workspace", () => {
    expect(reservationMigration).toContain(
      "from public.walkthrough_deletion_tombstones t",
    );
    expect(reservationMigration).toContain(
      "scope.organization_id = p_organization_id",
    );
    expect(reservationMigration).toContain(
      "scope.owner_id = p_owner_id",
    );
    expect(reservationMigration).not.toContain(
      "m.user_id::text = (storage.foldername(o.name))[1]",
    );
    const reservationTable = reservationMigration.slice(
      reservationMigration.indexOf(
        "create table if not exists public.audio_upload_reservations",
      ),
      reservationMigration.indexOf(
        "create index if not exists audio_upload_reservations_scope_cleanup_idx",
      ),
    );
    expect(reservationTable).not.toContain("on delete cascade");
    expect(reservationMigration).toContain(
      "delete from public.audio_upload_reservations r",
    );
  });

  it("retains deletion tombstones until contract capabilities are expired", () => {
    expect(reservationMigration).toContain(
      "create table if not exists public.walkthrough_deletion_tombstones",
    );
    expect(reservationMigration).toContain("schedule_walkthrough_deletions");
    expect(reservationMigration).toContain(
      "claim_walkthrough_deletion_purges",
    );
    expect(reservationMigration).toContain(
      "c.contract_enforced_at <= now() - interval '26 hours'",
    );
    expect(reservationMigration).toContain(
      "r.walkthrough_id = t.walkthrough_id",
    );
    expect(reservationMigration).toContain("r.expires_at > now()");
    expect(reservationMigration).not.toContain("w.deleted_at is null\n        and (\n          (p_organization_id");
  });

  it("rejects mixed-authorization deletion batches before mutating parents", () => {
    const authorizationCheck = reservationMigration.indexOf(
      "cardinality(v_authorized_ids) <> cardinality(v_requested_ids)",
    );
    const tombstoneInsert = reservationMigration.indexOf(
      "insert into public.walkthrough_deletion_tombstones",
    );
    expect(authorizationCheck).toBeGreaterThan(0);
    expect(tombstoneInsert).toBeGreaterThan(authorizationCheck);
    expect(reservationMigration).toContain(
      "raise exception 'walkthrough deletion authorization failed'",
    );
    expect(reservationMigration).toContain("for update\n  ) authorized");
  });

  it("allows multiple completed captures while retaining one active-session constraint", () => {
    expect(sessionHistoryMigration).toContain(
      "drop index if exists public.audio_recordings_one_master_per_walkthrough_idx",
    );
    expect(sessionHistoryMigration).toContain(
      "audio_recordings_one_active_per_walkthrough_idx",
    );
    expect(sessionHistoryMigration).toContain(
      "where deleted_at is null and ended_at is null",
    );
  });

  it("documents preflight and client grace before the restrictive contract", () => {
    const expand = operationalGuardrails.indexOf("Expand DB first");
    const preflight = operationalGuardrails.indexOf("Deploy web preflight");
    const mobile = operationalGuardrails.indexOf("Release compatible mobile");
    const grace = operationalGuardrails.indexOf("Hold a compatibility grace");
    const contract = operationalGuardrails.indexOf("Contract last");
    expect([expand, preflight, mobile, grace, contract].every((value) => value >= 0)).toBe(true);
    expect(expand).toBeLessThan(preflight);
    expect(preflight).toBeLessThan(mobile);
    expect(mobile).toBeLessThan(grace);
    expect(grace).toBeLessThan(contract);
  });
});
