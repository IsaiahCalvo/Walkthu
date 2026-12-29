import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { ANNOTATION_MUTATION_LIMITS } from "@/lib/annotation-mutation";

export type SaveSize = { marks: number; chars: number; points: number };

const NOTHING: SaveSize = { marks: 0, chars: 0, points: 0 };
const sizes = new WeakMap<object, SaveSize>();

function sizeOf(stroke: AnnotationStroke | null | undefined): SaveSize {
  if (!stroke) return NOTHING;
  const known = sizes.get(stroke);
  if (known) return known;
  const { geometry } = stroke;
  const lines = geometry?.type === "outline" ? geometry.polygons.flat() : (geometry?.segments ?? [stroke.points]);
  const size = {
    marks: 1,
    chars: JSON.stringify(stroke).length,
    points: lines.reduce((sum, line) => sum + line.length, 0),
  };
  sizes.set(stroke, size);
  return size;
}

/**
 * What one mark adds to a save. `before` is what an Undo sends back: undoing a
 * wipe or a delete carries the whole old marks, which can be the bigger half.
 */
export function markSaveSize(after: AnnotationStroke | null, before?: AnnotationStroke | null): SaveSize {
  const [a, b] = [sizeOf(after), sizeOf(before)];
  return { marks: 1, chars: Math.max(a.chars, b.chars), points: Math.max(a.points, b.points) };
}

export function addSaveSize(left: SaveSize, right: SaveSize): SaveSize {
  return { marks: left.marks + right.marks, chars: left.chars + right.chars, points: left.points + right.points };
}

/** True while the server takes it in one go, with room for the ids and the outline the save adds. */
export function fitsOneSave({ marks, chars, points }: SaveSize): boolean {
  return (
    marks <= ANNOTATION_MUTATION_LIMITS.maxOperations &&
    chars <= ANNOTATION_MUTATION_LIMITS.maxJsonBytes / 2 &&
    points <= ANNOTATION_MUTATION_LIMITS.maxPointsPerBatch
  );
}
