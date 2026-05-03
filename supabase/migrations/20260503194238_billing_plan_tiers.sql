alter table public.billing_plan_requirements
  add column if not exists display_name text,
  add column if not exists monthly_price_cents integer,
  add column if not exists cloud_transcription_minutes integer,
  add column if not exists max_transcription_minutes integer,
  add column if not exists included_cloud_transcriptions integer;

insert into public.billing_plan_requirements (
  plan,
  display_name,
  minimum_seats,
  monthly_price_cents,
  cloud_transcription_minutes,
  max_transcription_minutes,
  included_cloud_transcriptions
)
values
  ('free', 'Free', 1, 0, 150, 30, 5),
  ('pro', 'Pro 50', 1, 999, 3000, 120, null),
  ('pro_50', 'Pro 50', 1, 999, 3000, 120, null),
  ('pro_75', 'Pro 75', 1, 1499, 4500, 150, null),
  ('pro_100', 'Pro 100', 1, 1999, 6000, 180, null),
  ('pro_150', 'Pro 150', 1, 2499, 9000, 180, null),
  ('enterprise', 'Enterprise', 3, 2000, 9000, 180, null),
  ('developer', 'Developer', 1, null, null, null, null)
on conflict (plan) do update set
  display_name = excluded.display_name,
  minimum_seats = excluded.minimum_seats,
  monthly_price_cents = excluded.monthly_price_cents,
  cloud_transcription_minutes = excluded.cloud_transcription_minutes,
  max_transcription_minutes = excluded.max_transcription_minutes,
  included_cloud_transcriptions = excluded.included_cloud_transcriptions,
  updated_at = now();
