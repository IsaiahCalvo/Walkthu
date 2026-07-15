-- KAL-37: deterministic domain cleanup, reusable personal/org rules, and
-- application traces. This is stacked after KAL-187 because both wrappers
-- deliberately reuse its locked, actor-validated publication/edit RPCs.

begin;

create or replace function private.is_valid_transcript_cleanup_term(
  p_value text,
  p_max_characters integer
)
returns boolean
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $function$
  with normalized as (
    select regexp_replace(trim(p_value), '\s+', ' ', 'g') value
  )
  select p_value is not null
    and p_max_characters > 0
    and char_length(normalized.value) between 1 and p_max_characters
    and (
      select count(*)
      from regexp_matches(
        normalized.value,
        '[[:alnum:]_]+([-''’][[:alnum:]_]+)*',
        'g'
      )
    ) between 1 and 8
  from normalized
$function$;

create or replace function private.transcript_cleanup_builtin_rules()
returns table(
  rule_identifier text,
  source_text text,
  source_key text,
  replacement_text text,
  replacement_key text
)
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $function$
  select * from (values
    ('builtin:vercada', 'vercada', 'vercada', 'Verkada', 'verkada'),
    ('builtin:verkata', 'verkata', 'verkata', 'Verkada', 'verkada'),
    ('builtin:verkada', 'verkada', 'verkada', 'Verkada', 'verkada'),
    (
      'builtin:eastern-data-com', 'eastern data com', 'eastern data com',
      'Eastern Datacom', 'eastern datacom'
    ),
    (
      'builtin:eastern-datacom', 'eastern datacom', 'eastern datacom',
      'Eastern Datacom', 'eastern datacom'
    ),
    ('builtin:command', 'command', 'command', 'Command', 'command'),
    ('builtin:intercom', 'intercom', 'intercom', 'intercom', 'intercom'),
    (
      'builtin:access-control', 'access control', 'access control',
      'access control', 'access control'
    ),
    (
      'builtin:air-quality', 'air quality', 'air quality', 'air quality',
      'air quality'
    ),
    ('builtin:archive', 'archive', 'archive', 'archive', 'archive'),
    ('builtin:alerts', 'alerts', 'alerts', 'alerts', 'alerts'),
    ('builtin:sensors', 'sensors', 'sensors', 'sensors', 'sensors')
  ) builtin(
    rule_identifier, source_text, source_key, replacement_text,
    replacement_key
  )
$function$;

revoke all on function private.is_valid_transcript_cleanup_term(text, integer)
  from public, anon, authenticated;
revoke all on function private.transcript_cleanup_builtin_rules()
  from public, anon, authenticated;
grant execute on function private.is_valid_transcript_cleanup_term(text, integer)
  to service_role;
grant execute on function private.transcript_cleanup_builtin_rules()
  to service_role;

create table public.transcript_cleanup_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  scope text not null check (scope in ('personal', 'organization')),
  name text not null check (char_length(trim(name)) between 1 and 100),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (scope = 'personal' and owner_id is not null and organization_id is null)
    or (
      scope = 'organization' and owner_id is null
      and organization_id is not null
    )
  )
);

create unique index transcript_cleanup_profiles_personal_owner_uidx
  on public.transcript_cleanup_profiles(owner_id)
  where scope = 'personal' and organization_id is null;
create unique index transcript_cleanup_profiles_organization_uidx
  on public.transcript_cleanup_profiles(organization_id)
  where scope = 'organization';
create index transcript_cleanup_profiles_organization_lookup_idx
  on public.transcript_cleanup_profiles(organization_id, enabled)
  where scope = 'organization';

create table public.transcript_cleanup_rules (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null
    references public.transcript_cleanup_profiles(id) on delete cascade,
  created_by uuid not null,
  source_text text not null
    check (
      private.is_valid_transcript_cleanup_term(source_text, 100)
      and source_text = regexp_replace(trim(source_text), '\s+', ' ', 'g')
    ),
  source_key text not null
    check (char_length(source_key) between 1 and 100),
  replacement_text text not null
    check (
      private.is_valid_transcript_cleanup_term(replacement_text, 200)
      and replacement_text = regexp_replace(
        trim(replacement_text), '\s+', ' ', 'g'
      )
    ),
  priority integer not null default 0
    check (priority between -1000 and 1000),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(profile_id, source_key),
  check (
    source_key = lower(regexp_replace(trim(source_text), '\s+', ' ', 'g'))
  )
);

create index transcript_cleanup_rules_profile_effective_idx
  on public.transcript_cleanup_rules(profile_id, enabled, priority desc, id);
create index transcript_cleanup_rules_created_by_idx
  on public.transcript_cleanup_rules(created_by);

create table public.transcript_cleanup_applications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  walkthrough_id uuid not null
    references public.walkthroughs(id) on delete cascade,
  recording_id uuid not null
    references public.audio_recordings(id) on delete cascade,
  transcript_id uuid not null
    references public.transcripts(id) on delete cascade,
  generation_job_id uuid not null
    references public.ai_jobs(id) on delete cascade,
  rule_id uuid references public.transcript_cleanup_rules(id) on delete set null,
  rule_source text not null
    check (rule_source in ('builtin', 'organization', 'personal')),
  rule_identifier text not null
    check (char_length(rule_identifier) between 1 and 200),
  source_text text not null
    check (private.is_valid_transcript_cleanup_term(source_text, 100)),
  replacement_text text not null
    check (private.is_valid_transcript_cleanup_term(replacement_text, 200)),
  matched_text text not null
    check (char_length(matched_text) between 1 and 200),
  start_offset integer not null check (start_offset >= 0),
  end_offset integer not null check (end_offset > start_offset),
  created_at timestamptz not null default now()
);

create index transcript_cleanup_applications_transcript_trace_idx
  on public.transcript_cleanup_applications(
    transcript_id, start_offset, end_offset, created_at
  );
create index transcript_cleanup_applications_walkthrough_trace_idx
  on public.transcript_cleanup_applications(walkthrough_id, created_at desc);
create index transcript_cleanup_applications_organization_idx
  on public.transcript_cleanup_applications(organization_id);
create index transcript_cleanup_applications_recording_idx
  on public.transcript_cleanup_applications(recording_id);
create index transcript_cleanup_applications_rule_idx
  on public.transcript_cleanup_applications(rule_id)
  where rule_id is not null;
create index transcript_cleanup_applications_job_idx
  on public.transcript_cleanup_applications(generation_job_id);

comment on column public.transcript_cleanup_rules.created_by is
  'Attribution only. Rules follow profile retention so organization rules can outlive their creator.';

alter table public.transcript_cleanup_profiles enable row level security;
alter table public.transcript_cleanup_rules enable row level security;
alter table public.transcript_cleanup_applications enable row level security;

create policy transcript_cleanup_profiles_read on public.transcript_cleanup_profiles
  for select to authenticated
  using (
    (scope = 'personal' and owner_id = (select auth.uid()))
    or (
      scope = 'organization'
      and private.is_org_member(organization_id)
    )
  );
create policy transcript_cleanup_rules_read on public.transcript_cleanup_rules
  for select to authenticated
  using (
    exists (
      select 1 from public.transcript_cleanup_profiles profile
      where profile.id = transcript_cleanup_rules.profile_id
        and profile.enabled
        and (
          (profile.scope = 'personal'
           and profile.owner_id = (select auth.uid()))
          or (
            profile.scope = 'organization'
            and private.is_org_member(profile.organization_id)
          )
        )
    )
  );
create policy transcript_cleanup_applications_read
  on public.transcript_cleanup_applications
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (
      organization_id is not null
      and private.is_org_member(organization_id)
    )
  );

revoke all on public.transcript_cleanup_profiles,
  public.transcript_cleanup_rules,
  public.transcript_cleanup_applications
  from public, anon, authenticated;
grant select on public.transcript_cleanup_profiles,
  public.transcript_cleanup_rules,
  public.transcript_cleanup_applications
  to authenticated;
grant select, insert, update, delete on public.transcript_cleanup_profiles,
  public.transcript_cleanup_rules,
  public.transcript_cleanup_applications
  to service_role;

create or replace function public.effective_transcript_cleanup_rules(
  p_actor_id uuid,
  p_organization_id uuid
)
returns table(
  id uuid,
  source_text text,
  replacement_text text,
  scope text,
  priority integer
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
stable
as $$
declare
  v_effective_rule_count integer;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_actor_id is null then
    raise exception 'cleanup rule actor is required' using errcode = '22023';
  end if;

  select count(*)::integer into v_effective_rule_count
  from (
    select rule.source_key
    from public.transcript_cleanup_profiles profile
    join public.transcript_cleanup_rules rule on rule.profile_id = profile.id
    where profile.enabled and rule.enabled
      and (
        (
          profile.scope = 'personal'
          and profile.organization_id is null
          and profile.owner_id = p_actor_id
        )
        or (
          profile.scope = 'organization'
          and profile.organization_id = p_organization_id
          and exists (
            select 1 from public.organization_members member
            where member.organization_id = p_organization_id
              and member.user_id = p_actor_id
              and member.status = 'active'
          )
        )
      )
    union
    select builtin.source_key
    from private.transcript_cleanup_builtin_rules() builtin
  ) effective_source;
  if v_effective_rule_count > 200 then
    raise exception 'effective transcript cleanup rule limit exceeded'
      using errcode = '54000';
  end if;

  return query
  select effective.id, effective.source_text, effective.replacement_text,
    effective.scope, effective.priority
  from (
    select distinct on (rule.source_key)
      rule.id, rule.source_text, rule.replacement_text, profile.scope,
      rule.priority
    from public.transcript_cleanup_profiles profile
    join public.transcript_cleanup_rules rule on rule.profile_id = profile.id
    where profile.enabled and rule.enabled
      and (
        (
          profile.scope = 'personal'
          and profile.organization_id is null
          and profile.owner_id = p_actor_id
        )
        or (
          profile.scope = 'organization'
          and profile.organization_id = p_organization_id
          and exists (
            select 1 from public.organization_members member
            where member.organization_id = p_organization_id
              and member.user_id = p_actor_id
              and member.status = 'active'
          )
        )
      )
    order by rule.source_key,
      case profile.scope when 'personal' then 0 else 1 end,
      rule.priority desc,
      char_length(rule.source_text) desc,
      rule.id
  ) effective
  order by
    case effective.scope when 'personal' then 0 else 1 end,
    effective.priority desc,
    char_length(effective.source_text) desc,
    effective.id;
end;
$$;

revoke all on function public.effective_transcript_cleanup_rules(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.effective_transcript_cleanup_rules(uuid, uuid)
  to service_role;

create or replace function public.commit_transcript_cue_edit_with_cleanup_rules(
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_transcript_id uuid,
  p_expected_revision integer,
  p_storage_path text,
  p_cues jsonb,
  p_corrections jsonb
)
returns table(
  revision integer,
  updated_at timestamptz,
  storage_path text,
  saved_correction_count integer
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_organization_id uuid;
  v_profile_id uuid;
  v_result record;
  v_saved_count integer;
  v_effective_rule_count integer;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_corrections, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_corrections, '[]'::jsonb)) not between 1 and 20 then
    raise exception 'transcript cleanup corrections are invalid'
      using errcode = '22023';
  end if;
  if p_actor_id is null then
    raise exception 'cleanup rule actor is required' using errcode = '22023';
  end if;

  -- A personal profile may not exist yet, so lock the actor row before reading
  -- the graph. Concurrent saves for one actor then validate against the
  -- immediately preceding committed rule set.
  perform 1
  from auth.users actor
  where actor.id = p_actor_id
  for update;

  v_organization_id := private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );
  perform 1 from public.transcripts transcript
  where transcript.id = p_transcript_id
    and transcript.walkthrough_id = p_walkthrough_id
    and transcript.kind = 'cleaned'
    and transcript.revision = p_expected_revision
    and transcript.is_current
    and transcript.deleted_at is null
    and transcript.stale_at is null
    and transcript.superseded_at is null
  for share;
  if not found then
    raise exception 'only cleaned transcripts can save cleanup rules'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_corrections) correction(
      "sourceText" text,
      "replacementText" text
    )
    where not private.is_valid_transcript_cleanup_term(
        correction."sourceText", 100
      )
      or not private.is_valid_transcript_cleanup_term(
        correction."replacementText", 200
      )
  ) then
    raise exception 'transcript cleanup corrections are invalid'
      using errcode = '22023';
  end if;

  with incoming as (
    select distinct lower(regexp_replace(
      trim(correction."sourceText"), '\s+', ' ', 'g'
    )) source_key
    from jsonb_to_recordset(p_corrections) correction(
      "sourceText" text,
      "replacementText" text
    )
  ), effective_source as (
    select incoming.source_key from incoming
    union
    select rule.source_key
    from public.transcript_cleanup_profiles profile
    join public.transcript_cleanup_rules rule on rule.profile_id = profile.id
    where rule.enabled
      and (
        (
          profile.scope = 'personal' and profile.owner_id = p_actor_id
          and profile.organization_id is null
        )
        or (
          profile.enabled and profile.scope = 'organization'
          and profile.organization_id = v_organization_id
          and exists (
            select 1 from public.organization_members member
            where member.organization_id = v_organization_id
              and member.user_id = p_actor_id
              and member.status = 'active'
          )
        )
      )
    union
    select builtin.source_key
    from private.transcript_cleanup_builtin_rules() builtin
  )
  select count(*)::integer into v_effective_rule_count from effective_source;
  if v_effective_rule_count > 200 then
    raise exception 'effective transcript cleanup rule limit exceeded'
      using errcode = '54000';
  end if;

  -- Reject exact source/target chains so reprocessing stays idempotent. Case
  -- normalization of one term remains valid (for example vercada -> Verkada).
  if exists (
    with incoming as (
      select distinct
        lower(regexp_replace(trim(correction."sourceText"), '\s+', ' ', 'g'))
          source_key,
        lower(regexp_replace(
          trim(correction."replacementText"), '\s+', ' ', 'g'
        )) replacement_key,
        regexp_replace(
          trim(correction."replacementText"), '\s+', ' ', 'g'
        ) replacement_text
      from jsonb_to_recordset(p_corrections) correction(
        "sourceText" text,
        "replacementText" text
      )
    ), effective_rules as (
      select rule.source_key,
        lower(regexp_replace(trim(rule.replacement_text), '\s+', ' ', 'g'))
          replacement_key,
        rule.replacement_text
      from public.transcript_cleanup_profiles profile
      join public.transcript_cleanup_rules rule on rule.profile_id = profile.id
      where rule.enabled
        and (
          (
            profile.scope = 'personal' and profile.owner_id = p_actor_id
            and profile.organization_id is null
          )
          or (
            profile.enabled and profile.scope = 'organization'
            and profile.organization_id = v_organization_id
            and exists (
              select 1 from public.organization_members member
              where member.organization_id = v_organization_id
                and member.user_id = p_actor_id
                and member.status = 'active'
            )
          )
        )
      union all
      select builtin.source_key, builtin.replacement_key,
        builtin.replacement_text
      from private.transcript_cleanup_builtin_rules() builtin
    )
    select 1 from incoming candidate
    join effective_rules existing
      on (
        (
          candidate.replacement_key = existing.source_key
          and candidate.replacement_text <> existing.replacement_text
        )
        or (
          existing.replacement_key = candidate.source_key
          and existing.replacement_text <> candidate.replacement_text
        )
      )
    where candidate.source_key <> existing.source_key
    union all
    select 1 from incoming first_rule
    join incoming second_rule
      on first_rule.replacement_key = second_rule.source_key
        and first_rule.replacement_text <> second_rule.replacement_text
    where first_rule.source_key <> second_rule.source_key
  ) then
    raise exception 'cleanup rule chain is not allowed' using errcode = '22023';
  end if;

  select * into strict v_result
  from public.commit_transcript_cue_edit(
    p_actor_id, p_walkthrough_id, p_transcript_id, p_expected_revision,
    p_storage_path, p_cues
  );

  insert into public.transcript_cleanup_profiles(
    owner_id, organization_id, scope, name, enabled, updated_at
  ) values (
    p_actor_id, null, 'personal', 'My transcript corrections', true, now()
  )
  on conflict (owner_id)
    where scope = 'personal' and organization_id is null
  do update set enabled = true, updated_at = excluded.updated_at
  returning transcript_cleanup_profiles.id into v_profile_id;

  insert into public.transcript_cleanup_rules(
    profile_id, created_by, source_text, source_key, replacement_text,
    priority, enabled, updated_at
  )
  select v_profile_id, p_actor_id,
    regexp_replace(trim(correction."sourceText"), '\s+', ' ', 'g'),
    lower(regexp_replace(trim(correction."sourceText"), '\s+', ' ', 'g')),
    regexp_replace(trim(correction."replacementText"), '\s+', ' ', 'g'),
    100, true, now()
  from jsonb_to_recordset(p_corrections) correction(
    "sourceText" text,
    "replacementText" text
  )
  on conflict (profile_id, source_key) do update
  set source_text = excluded.source_text,
      replacement_text = excluded.replacement_text,
      priority = excluded.priority,
      enabled = true,
      updated_at = excluded.updated_at;

  select count(distinct lower(regexp_replace(
      trim(correction."sourceText"), '\s+', ' ', 'g'
    )))::integer into v_saved_count
  from jsonb_to_recordset(p_corrections) correction(
    "sourceText" text,
    "replacementText" text
  );

  return query select v_result.revision, v_result.updated_at,
    v_result.storage_path, v_saved_count;
end;
$$;

revoke all on function public.commit_transcript_cue_edit_with_cleanup_rules(
  uuid, uuid, uuid, integer, text, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.commit_transcript_cue_edit_with_cleanup_rules(
  uuid, uuid, uuid, integer, text, jsonb, jsonb
) to service_role;

create or replace function public.publish_transcription_job_outputs_with_cleanup(
  p_job_id uuid,
  p_attempt_id uuid,
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_recording_id uuid,
  p_raw_transcript_id uuid,
  p_cleaned_transcript_id uuid,
  p_raw_storage_path text,
  p_cleaned_storage_path text,
  p_provider text,
  p_model text,
  p_provider_profile text,
  p_cues jsonb,
  p_cleanup_applications jsonb
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_organization_id uuid;
  v_published boolean;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_cleanup_applications, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_cleanup_applications, '[]'::jsonb)) > 1000 then
    raise exception 'transcript cleanup application is invalid'
      using errcode = '22023';
  end if;

  select walkthrough.organization_id into v_organization_id
  from public.walkthroughs walkthrough
  where walkthrough.id = p_walkthrough_id and walkthrough.deleted_at is null;
  if not found then
    raise exception 'transcript cleanup application is invalid'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_cleanup_applications, '[]'::jsonb))
      application(
        "ruleId" text,
        "ruleSource" text,
        "sourceText" text,
        "replacementText" text,
        "matchedText" text,
        "startOffset" integer,
        "endOffset" integer
      )
    where application."ruleSource" not in (
        'builtin', 'organization', 'personal'
      )
      or nullif(trim(coalesce(application."ruleId", '')), '') is null
      or not private.is_valid_transcript_cleanup_term(
        application."sourceText", 100
      )
      or not private.is_valid_transcript_cleanup_term(
        application."replacementText", 200
      )
      or nullif(application."matchedText", '') is null
      or char_length(application."matchedText") > 200
      or application."startOffset" < 0
      or application."endOffset" <= application."startOffset"
      or (
        application."ruleSource" = 'builtin'
        and not exists (
          select 1 from private.transcript_cleanup_builtin_rules() builtin
          where builtin.rule_identifier = application."ruleId"
            and builtin.source_text = application."sourceText"
            and builtin.replacement_text = application."replacementText"
        )
      )
      or (
        application."ruleSource" in ('personal', 'organization')
        and not exists (
          select 1
          from public.transcript_cleanup_rules rule
          join public.transcript_cleanup_profiles profile
            on profile.id = rule.profile_id
          where rule.id = application."ruleId"::uuid
            and rule.enabled and profile.enabled
            and rule.source_text = application."sourceText"
            and rule.replacement_text = application."replacementText"
            and profile.scope = application."ruleSource"
            and (
              (
                profile.scope = 'personal'
                and profile.owner_id = p_actor_id
                and profile.organization_id is null
              )
              or (
                profile.scope = 'organization'
                and profile.organization_id = v_organization_id
                and exists (
                  select 1 from public.organization_members member
                  where member.organization_id = v_organization_id
                    and member.user_id = p_actor_id
                    and member.status = 'active'
                )
              )
            )
        )
      )
  ) then
    raise exception 'transcript cleanup application is invalid'
      using errcode = '22023';
  end if;

  select public.publish_transcription_job_outputs(
    p_job_id, p_attempt_id, p_actor_id, p_walkthrough_id, p_recording_id,
    p_raw_transcript_id, p_cleaned_transcript_id, p_raw_storage_path,
    p_cleaned_storage_path, p_provider, p_model, p_provider_profile, p_cues
  ) into v_published;
  if not coalesce(v_published, false) then
    raise exception 'transcription output publication was rejected'
      using errcode = '55000';
  end if;

  delete from public.transcript_cleanup_applications application
  where application.transcript_id = p_cleaned_transcript_id;
  insert into public.transcript_cleanup_applications(
    owner_id, organization_id, walkthrough_id, recording_id, transcript_id,
    generation_job_id, rule_id, rule_source, rule_identifier, source_text,
    replacement_text, matched_text, start_offset, end_offset
  )
  select p_actor_id, v_organization_id, p_walkthrough_id, p_recording_id,
    p_cleaned_transcript_id, p_job_id,
    case when application."ruleSource" = 'builtin' then null
      else application."ruleId"::uuid end,
    application."ruleSource", application."ruleId",
    application."sourceText", application."replacementText",
    application."matchedText", application."startOffset",
    application."endOffset"
  from jsonb_to_recordset(coalesce(p_cleanup_applications, '[]'::jsonb))
    application(
      "ruleId" text,
      "ruleSource" text,
      "sourceText" text,
      "replacementText" text,
      "matchedText" text,
      "startOffset" integer,
      "endOffset" integer
    );

  return true;
end;
$$;

revoke all on function public.publish_transcription_job_outputs_with_cleanup(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, text, text,
  jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.publish_transcription_job_outputs_with_cleanup(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, text, text,
  jsonb, jsonb
) to service_role;

commit;
