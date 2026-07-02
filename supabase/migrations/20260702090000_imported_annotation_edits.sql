-- Imported-PDF-annotation edits (audit item 8, second half).
--
-- Annotations baked into an uploaded PDF (pdfjs `page.getAnnotations()`)
-- previously could only be "moved" in ephemeral per-page React state. Each
-- edit now persists as a row on the existing annotations chassis with
-- kind = 'imported-edit'. The `stroke` JSONB column carries the edit payload
-- instead of stroke geometry:
--
--   { "sourceId":     pdfjs annotation id (stable per document),
--     "box":          { leftPct, topPct, widthPct, heightPct } in [0..1]
--                     percent-of-page, same convention as stroke points,
--     "rotationDeg":  [0..360) absolute rotation,
--     "hidden":       true = deletion tombstone (undo restores by flipping) }
--
-- Read-model safety: mapAnnotationsByPage filters kind to pen/highlighter
-- (and requires stroke.points), so these rows never leak into the stroke
-- layer or share-mode read paths. Owner RLS from 20260430213000 applies
-- unchanged.

alter table public.annotations drop constraint if exists annotations_kind_check;
alter table public.annotations
  add constraint annotations_kind_check
  check (kind in ('pen', 'highlighter', 'imported-edit'));

-- One live edit row per source annotation per page. The server action does a
-- select-then-update/insert; this index makes the race a hard failure instead
-- of a silent duplicate. floor_id is nullable, so coalesce into the key.
create unique index if not exists annotations_imported_edit_source_idx
  on public.annotations (
    walkthrough_id,
    page_index,
    coalesce(floor_id::text, ''),
    (stroke->>'sourceId')
  )
  where kind = 'imported-edit' and deleted_at is null;
