-- People who sign in with a Kal Voe account, Google or Microsoft arrive with
-- `full_name` / `name` in their metadata instead of `display_name`. Use those
-- before falling back to the part of the email before the @.
create or replace function app_private.create_profile_for_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(new.email, '@', 1)
    )
  )
  on conflict (id) do update set
    email = excluded.email,
    updated_at = now();

  return new;
end;
$function$;
