alter table public.transcript_insights
  add column if not exists sections jsonb not null default '[]'::jsonb,
  add column if not exists document_json jsonb not null default '{"type":"doc","content":[]}'::jsonb;
