-- KAL-187 enforcement rollback. This restores the expand phase's
-- legacy-compatible direct tombstone while retaining canonical path guards,
-- transactional dependent cleanup, and durable cleanup jobs.

drop trigger if exists enforce_node_deletion_boundary on public.nodes;
drop function if exists private.enforce_node_deletion_boundary();

grant delete on public.nodes to authenticated;
grant delete on public.notes to authenticated;
grant delete on public.media_assets to authenticated;
grant delete on public.note_links to authenticated;
grant delete on public.audio_ranges to authenticated;
grant delete on public.annotations to authenticated;
grant delete on public.floors to authenticated;
grant delete on public.walkthroughs to authenticated;
