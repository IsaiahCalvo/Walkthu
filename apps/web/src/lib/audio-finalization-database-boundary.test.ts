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
const contractRollback = readFileSync(
  join(
    repoRoot,
    "supabase/contract/20260712024000_rollback_server_validated_audio_finalization.sql",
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
  it("observes direct writes during expand and blocks them only in contract", () => {
    expect(reservationMigration).toContain(
      "create trigger observe_audio_recording_legacy_mutation",
    );
    expect(reservationMigration).not.toContain(
      "create trigger protect_audio_recording_deletion_fields",
    );
    expect(contractMigration).toContain(
      "create trigger protect_audio_recording_deletion_fields",
    );
    expect(contractMigration).toContain(
      "before insert or update or delete on public.audio_recordings",
    );
    expect(contractMigration).toContain(
      "raise exception 'audio storage path requires server validation'",
    );
    expect(reservationMigration).toContain(
      "coalesce((select auth.jwt() ->> 'role'), '') = 'service_role'",
    );
    expect(reservationMigration).toContain(
      "session_user in ('postgres', 'supabase_admin')",
    );
    expect(reservationMigration).not.toContain("current_user not in");
    expect(reservationMigration).not.toContain("auth.role()");
    expect(reservationMigration).toContain("using errcode = '42501'");
    expect(contractMigration).toContain(
      "new.walkthrough_id is distinct from old.walkthrough_id",
    );
    expect(contractMigration).toContain("new.owner_id is distinct from old.owner_id");
    expect(contractMigration).toContain(
      "new.duration_ms is distinct from old.duration_ms",
    );
    expect(reservationMigration).toContain(
      "from public, anon, authenticated",
    );
  });

  it("blocks ordinary authenticated inserts and deletes in both audio namespaces", () => {
    expect(contractMigration).toContain(
      "(storage.foldername(name))[1] = (select auth.uid())::text",
    );
    expect(contractMigration).toContain(
      "'recording-uploads' = any(storage.foldername(name))",
    );
    expect(contractMigration).toContain(
      "'recordings' = any(storage.foldername(name))",
    );
    expect(
      contractMigration.match(
        /'recording-uploads' = any\(storage\.foldername\(name\)\)/g,
      ),
    ).toHaveLength(2);
    expect(contractMigration).not.toContain("storage.buckets");
  });

  it("serializes worst-case capacity and leases finalization before cleanup", () => {
    expect(reservationMigration).toContain("create table if not exists public.audio_upload_reservations");
    expect(reservationMigration).toContain("pg_advisory_xact_lock");
    expect(reservationMigration).toContain("'audio-org:' || p_organization_id::text");
    expect(reservationMigration).toContain(
      "v_walkthrough.organization_id is distinct from p_organization_id",
    );
    expect(reservationMigration).toContain("sum(r.reserved_bytes)");
    expect(reservationMigration).toContain("v_used_bytes + v_other_reserved_bytes + p_reserved_bytes");
    expect(reservationMigration).toContain("for update skip locked");
    expect(reservationMigration).toContain("p_reserved_bytes > 104857600");
    expect(reservationMigration).toContain("status = 'finalizing'");
    expect(reservationMigration).toContain("interval '5 minutes'");
    expect(reservationMigration).toContain("interval '28 hours'");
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

  it("uses an exact-path ledger and indexed workspace counters instead of an authorization-time Storage scan", () => {
    expect(reservationMigration).toContain(
      "create table if not exists public.walkthrough_storage_ledger",
    );
    expect(reservationMigration).toContain(
      "create table if not exists public.walkthrough_storage_workspace_usage",
    );
    expect(reservationMigration).toContain(
      "create trigger sync_walkthrough_storage_ledger",
    );
    const sourceLock = reservationMigration.indexOf(
      "lock table\n  public.organization_members,",
    );
    const objectSnapshot = reservationMigration.indexOf("with parsed_objects as (");
    const storageTrigger = reservationMigration.indexOf(
      "create trigger sync_walkthrough_storage_ledger",
    );
    const finalReferenceTrigger = reservationMigration.indexOf(
      "create trigger reconcile_node_type_storage_reference",
    );
    const backfillTimestamp = reservationMigration.indexOf(
      "ledger_backfilled_at = now()",
    );
    expect(sourceLock).toBeGreaterThan(-1);
    expect(reservationMigration.slice(sourceLock, objectSnapshot)).toContain(
      "storage.objects\nin share row exclusive mode;",
    );
    expect(sourceLock).toBeLessThan(objectSnapshot);
    expect(storageTrigger).toBeLessThan(finalReferenceTrigger);
    expect(finalReferenceTrigger).toBeLessThan(backfillTimestamp);
    expect(reservationMigration).toContain("ledger_backfilled_at = now()");
    expect(reservationMigration).toContain(
      "walkthrough_storage_workspace_usage_pkey",
    );
    expect(reservationMigration).toContain(
      "transcripts_storage_path_exact_idx",
    );
    expect(reservationMigration).toContain(
      "movement_paths_storage_path_exact_idx",
    );
    expect(reservationMigration).toContain(
      "node_types_icon_storage_path_exact_idx",
    );
    expect(reservationMigration).toContain(
      "create constraint trigger validate_walkthrough_storage_object_bytes",
    );
    expect(reservationMigration).toContain("deferrable initially deferred");
    expect(reservationMigration).not.toContain(
      "create or replace function private.audio_quota_storage_usage_bytes",
    );
  });

  it("replaces broad mutation policies only in contract and has an executable rollback", () => {
    expect(contractMigration).toContain(
      "create policy walkthroughs_owner_or_org_update",
    );
    expect(contractMigration).toContain(
      "create policy audio_recordings_owner_or_org_update",
    );
    expect(reservationMigration).not.toContain(
      "revoke delete on public.walkthroughs from authenticated",
    );
    expect(reservationMigration).not.toContain(
      "revoke delete on public.audio_recordings from authenticated",
    );
    expect(contractMigration).toContain(
      "revoke delete on public.walkthroughs from authenticated",
    );
    expect(contractMigration).toContain(
      "revoke delete on public.audio_recordings from authenticated",
    );
    expect(contractMigration).toContain(
      "new.deleted_at is distinct from old.deleted_at",
    );
    expect(reservationMigration).toContain(
      "Organization walkthrough access requires active membership",
    );
    expect(reservationMigration).toContain("m.status = 'active'");
    expect(reservationMigration).not.toContain(
      "w.organization_id is not null and w.owner_id = p_user_id",
    );
    expect(contractRollback).toContain("set enforce_reservations = false");
    expect(contractRollback).toContain(
      "create policy audio_recordings_owner_or_org_all",
    );
    expect(contractRollback).toContain(
      "grant select, insert, update, delete on public.walkthroughs",
    );
  });

  it("atomically tombstones recording deletion and retains exact cleanup identity", () => {
    expect(reservationMigration).toContain(
      "create table if not exists public.audio_recording_deletion_tombstones",
    );
    expect(reservationMigration).toContain(
      "create or replace function public.schedule_audio_recording_deletion",
    );
    expect(reservationMigration).toContain(
      "claim_audio_recording_deletion_purges",
    );
    expect(reservationMigration).toContain(
      "complete_audio_recording_deletion_purge",
    );
    expect(reservationMigration).toContain("object_names text[] not null");
    expect(reservationMigration).toContain("now() + interval '28 hours'");
    expect(reservationMigration).toContain(
      "update public.audio_ranges",
    );
    expect(reservationMigration).toContain(
      "update public.transcript_insights",
    );
  });

  it("keeps completed deletion audit rows and refuses completion while exact bytes remain", () => {
    expect(reservationMigration).toContain("status = 'completed'");
    expect(reservationMigration).toContain("completed_at = now()");
    expect(reservationMigration).toContain(
      "from public.walkthrough_storage_ledger l",
    );
    expect(reservationMigration).toContain("from storage.objects o");
    expect(reservationMigration).not.toContain(
      "delete from public.walkthrough_deletion_tombstones",
    );
  });

  it("exposes measurable rollout and bounded backlog gates", () => {
    expect(reservationMigration).toContain(
      "create table if not exists private.audio_upload_rollout_metrics",
    );
    expect(reservationMigration).toContain("direct_audio_storage_write");
    expect(reservationMigration).toContain("legacy_finalization");
    expect(reservationMigration).toContain("rate_limited");
    expect(reservationMigration).toContain(
      "create or replace function public.audio_cleanup_backlog",
    );
    expect(contractMigration).toContain("ledger_backfilled_at <= now() - interval '28 hours'");
    expect(contractMigration).toContain("last_seen_at > now() - interval '28 hours'");
    expect(contractMigration).toContain("unclassified live Storage objects remain");
  });

  it("keeps retained bytes attributed to their durable workspace", () => {
    expect(reservationMigration).toContain(
      "from public.walkthrough_deletion_tombstones t",
    );
    expect(reservationMigration).toContain(
      "u.workspace_kind = v_workspace_kind",
    );
    expect(reservationMigration).toContain(
      "u.workspace_id = v_workspace_id",
    );
    expect(reservationMigration).toContain("r.organization_id = v_workspace_id");
    expect(reservationMigration).toContain("t.owner_id = v_workspace_id");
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

  it("rejects recording-ledger poisoning and all post-tombstone writes", () => {
    expect(reservationMigration).toContain(
      "create or replace function private.is_valid_audio_recording_storage_path",
    );
    expect(reservationMigration).toContain(
      "and private.is_valid_audio_recording_storage_path(\n        a.storage_path, a.id, a.owner_id, a.walkthrough_id",
    );
    expect(contractMigration).toContain(
      "raise exception 'invalid audio storage identity'",
    );
    expect(reservationMigration).toContain(
      "raise exception 'deleted recording rejects new Storage bytes'",
    );
    expect(reservationMigration).toContain(
      "raise exception 'deleted walkthrough rejects new Storage bytes'",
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
      "c.contract_enforced_at <= now() - interval '28 hours'",
    );
    expect(reservationMigration).toContain(
      "r.walkthrough_id = t.walkthrough_id",
    );
    expect(reservationMigration).toContain("r.expires_at > now()");
    expect(reservationMigration).not.toContain("w.deleted_at is null\n        and (\n          (p_organization_id");
  });

  it("rejects mixed-authorization deletion batches before mutating parents", () => {
    const scheduleFunction = reservationMigration.slice(
      reservationMigration.indexOf(
        "create or replace function public.schedule_walkthrough_deletions",
      ),
    );
    const authorizationCheck = scheduleFunction.indexOf(
      "cardinality(v_authorized_ids) <> cardinality(v_requested_ids)",
    );
    const tombstoneInsert = scheduleFunction.indexOf(
      "insert into public.walkthrough_deletion_tombstones",
    );
    expect(authorizationCheck).toBeGreaterThan(0);
    expect(tombstoneInsert).toBeGreaterThan(authorizationCheck);
    expect(scheduleFunction).toContain(
      "raise exception 'walkthrough deletion authorization failed'",
    );
    expect(scheduleFunction).toContain("for update\n  ) authorized");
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
