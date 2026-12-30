import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { SavedStrokeMutation } from "./use-stroke-annotation-actions";

function sameJson(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => sameJson(left[key], right[key]));
}

/**
 * What a finished eraser swipe changes. `started` holds the marks as they were
 * when the swipe began. A mark somebody else changed since is left alone; one
 * that only finished saving meanwhile (a new revision, or its first real id)
 * is the same ink, so the swipe still counts.
 */
export function erasedChanges(
  erased: Iterable<readonly [annotationId: string, stroke: AnnotationStroke | null]>,
  started: ReadonlyMap<string, AnnotationRecord>,
  annotations: readonly AnnotationRecord[],
): SavedStrokeMutation[] {
  const changes: SavedStrokeMutation[] = [];
  for (const [id, stroke] of erased) {
    // A new mark's first save can land mid-swipe and give it its real id.
    const before = started.get(id) ?? started.get(`optimistic-${id}`);
    if (!before) continue;
    const now = annotations.find((annotation) => annotation.id === id);
    if (!now) {
      if (id.startsWith("optimistic-")) changes.push({ annotation: before, stroke });
      continue;
    }
    if (now.stroke.locked || now.stroke.opacity <= 0) continue;
    const sameVersion = (now.revision ?? now.updated_at) === (before.revision ?? before.updated_at);
    // Its first save leaves out what is the usual ("solid"), so it reads
    // differently: a first version under a new id is still the same ink.
    const firstSave = before.id !== id && now.revision === 1;
    if (sameVersion || firstSave || sameJson(now.stroke, before.stroke)) changes.push({ annotation: now, stroke });
  }
  return changes;
}
