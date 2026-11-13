begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';
alter function private.annotation_stroke_point_count(jsonb) rename to annotation_stroke_point_count_before_shared_stack;
create function private.annotation_stroke_point_count(p_stroke jsonb) returns integer language plpgsql immutable set search_path = '' as $$
begin
 if p_stroke?'stackOrder' and (jsonb_typeof(p_stroke->'stackOrder')<>'number' or abs((p_stroke->>'stackOrder')::numeric)>1000000000) then return -1; end if;
 return private.annotation_stroke_point_count_before_shared_stack(p_stroke-'stackOrder');
end $$;
revoke all on function private.annotation_stroke_point_count_before_shared_stack(jsonb),private.annotation_stroke_point_count(jsonb) from public,anon,authenticated,service_role;
grant execute on function private.annotation_stroke_point_count_before_shared_stack(jsonb),private.annotation_stroke_point_count(jsonb) to postgres;
create function private.preserve_annotation_shared_stack() returns trigger language plpgsql set search_path = '' as $$
begin
 if old.stroke?'stackOrder' and not(new.stroke?'stackOrder') then new.stroke:=new.stroke||jsonb_build_object('stackOrder',old.stroke->'stackOrder'); end if;
 return new;
end $$;
revoke all on function private.preserve_annotation_shared_stack() from public,anon,authenticated,service_role;
create trigger preserve_annotation_shared_stack before update of stroke on public.annotations for each row execute function private.preserve_annotation_shared_stack();
notify pgrst,'reload schema';
commit;
