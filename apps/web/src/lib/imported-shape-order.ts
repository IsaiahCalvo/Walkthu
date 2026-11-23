export type ImportedShapeMove = "front" | "forward" | "backward" | "back";

/** Survey src/utils/annotationFamilyRules.js uses the physical key so Shift+] still works. */
export function zOrderDirectionForKey(event: Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): ImportedShapeMove | null {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return null;
  if (event.code === "BracketRight") return event.shiftKey ? "front" : "forward";
  if (event.code === "BracketLeft") return event.shiftKey ? "back" : "backward";
  return null;
}

export function importedShapeOrder(index: number, order?: number) {
  return order ?? index * 1024;
}

type Mark = { left: number; top: number; width: number; height: number; rotation: number; hidden?: boolean; style?: { order?: number } };
type StackEntry = { rank: number; annotation: Mark };

export function sortedImportedMarks<T extends Mark>(annotations: readonly T[]) {
  return annotations.map((annotation, index) => ({ annotation, rank: importedShapeOrder(index, annotation.style?.order) }))
    .filter(({ annotation }) => !annotation.hidden)
    .sort((a, b) => a.rank - b.rank);
}

function screenBox(mark: Mark) {
  const angle = mark.rotation * Math.PI / 180;
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
  const halfWidth = (mark.width * cos + mark.height * sin) / 2;
  const halfHeight = (mark.height * cos + mark.width * sin) / 2;
  const x = mark.left + mark.width / 2, y = mark.top + mark.height / 2;
  return { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight };
}

export function movedImportedOrder(stack: readonly StackEntry[], index: number, move: ImportedShapeMove): number | null {
  const own = stack[index];
  if (!own) return null;
  const step = move === "forward" || move === "front" ? 1 : -1;
  let destination = step > 0 ? stack.length - 1 : 0;
  if (move === "forward" || move === "backward") {
    // Survey advances one overlapping mark at a time, skipping unrelated marks.
    const box = screenBox(own.annotation);
    for (destination = index + step; stack[destination]; destination += step) {
      const other = screenBox(stack[destination]!.annotation);
      if (other.left <= box.right && other.right >= box.left && other.top <= box.bottom && other.bottom >= box.top) break;
    }
  }
  const neighbor = stack[destination];
  if (!neighbor || destination === index) return null;
  const beyond = stack[destination + step];
  return beyond ? (neighbor.rank + beyond.rank) / 2 : neighbor.rank + step * 1024;
}
