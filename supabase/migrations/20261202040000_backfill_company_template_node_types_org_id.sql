-- Backfill organization_id on template categories belonging to Company templates
-- (Walkthu #591). Idempotent and safe to run multiple times.
-- Companion migration required in the Survey repo targeting the live `walkthru` schema.

update public.node_types as nt
set organization_id = t.organization_id
from public.templates as t
where nt.template_id = t.id
  and nt.walkthrough_id is null
  and nt.organization_id is null
  and t.organization_id is not null;
