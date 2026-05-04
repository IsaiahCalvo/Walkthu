alter table public.billing_plan_requirements
  add column if not exists dynamic_ai_usage_billing boolean not null default false,
  add column if not exists dynamic_ai_usage_unit text,
  add column if not exists dynamic_ai_usage_price_cents integer
    check (dynamic_ai_usage_price_cents is null or dynamic_ai_usage_price_cents >= 0);

insert into public.billing_plan_requirements (
  plan,
  display_name,
  minimum_seats,
  monthly_price_cents,
  cloud_transcription_minutes,
  max_transcription_minutes,
  included_cloud_transcriptions,
  dynamic_ai_usage_billing,
  dynamic_ai_usage_unit,
  dynamic_ai_usage_price_cents
)
values
  ('free', 'Free', 1, 0, 60, 30, null, false, null, null),
  ('pro', 'Pro 50', 1, 999, 3000, 120, null, false, null, null),
  ('pro_50', 'Pro 50', 1, 999, 3000, 120, null, false, null, null),
  ('pro_75', 'Pro 75', 1, 1499, 4500, 150, null, false, null, null),
  ('pro_100', 'Pro 100', 1, 1999, 6000, 180, null, false, null, null),
  ('pro_150', 'Pro 150', 1, 2499, 9000, 180, null, false, null, null),
  ('enterprise', 'Enterprise', 3, 2000, null, null, null, true, 'ai_cost_cent', 1),
  ('developer', 'Developer', 1, null, null, null, null, false, null, null)
on conflict (plan) do update set
  display_name = excluded.display_name,
  minimum_seats = excluded.minimum_seats,
  monthly_price_cents = excluded.monthly_price_cents,
  cloud_transcription_minutes = excluded.cloud_transcription_minutes,
  max_transcription_minutes = excluded.max_transcription_minutes,
  included_cloud_transcriptions = excluded.included_cloud_transcriptions,
  dynamic_ai_usage_billing = excluded.dynamic_ai_usage_billing,
  dynamic_ai_usage_unit = excluded.dynamic_ai_usage_unit,
  dynamic_ai_usage_price_cents = excluded.dynamic_ai_usage_price_cents,
  updated_at = now();
