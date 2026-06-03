-- AI jobs and generated usage rows are server-owned accounting/state rows.
-- Authenticated clients may read their own rows for UI status, but direct
-- client inserts/updates can forge jobs, attempts, billing usage, or TTS
-- outputs. Server actions now write these tables through the service-role
-- client after ownership and quota checks.

revoke insert, update on public.ai_jobs from authenticated;
revoke insert, update on public.ai_job_attempts from authenticated;
revoke insert on public.billing_usage_events from authenticated;
revoke insert on public.organization_usage_events from authenticated;
revoke insert, update on public.tts_assets from authenticated;
revoke execute on function public.claim_ai_job(text, uuid, integer) from authenticated;

grant select on public.ai_jobs to authenticated;
grant select on public.ai_job_attempts to authenticated;
grant select on public.billing_usage_events to authenticated;
grant select on public.organization_usage_events to authenticated;
grant select on public.tts_assets to authenticated;
grant execute on function public.claim_ai_job(text, uuid, integer) to service_role;
