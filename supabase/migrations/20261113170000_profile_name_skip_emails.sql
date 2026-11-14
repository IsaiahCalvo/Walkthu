-- The Kal Voe account (Survey's login) sends the person's email as their
-- `name`. Skip any name that is an email, so the profile falls back to the
-- part before the @ instead of showing the whole address.
create or replace function app_private.create_profile_for_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  candidate text;
  chosen text;
begin
  foreach candidate in array array[
    new.raw_user_meta_data ->> 'display_name',
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name'
  ] loop
    candidate := nullif(btrim(candidate), '');
    if candidate is not null and position('@' in candidate) = 0 then
      chosen := candidate;
      exit;
    end if;
  end loop;

  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(chosen, split_part(new.email, '@', 1)))
  on conflict (id) do update set
    email = excluded.email,
    updated_at = now();

  return new;
end;
$function$;
