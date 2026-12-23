// Group (Nightly, flag "group-marks"), after Survey: marks that share a
// groupId pick and move together. A click on any member picks the whole
// group; copies of a group form a new group of their own. Groups never span
// pages: members are matched on their own page only.

type Grouped = { groupId?: string; locked?: boolean };
type Mark = { id: string; stroke: Grouped };

/** The ids to pick for `ids`: each picked member brings its whole group on its page. */
export function expandGroupSelection(
  ids: readonly string[],
  byPage: Readonly<Record<string, readonly Mark[]>>,
): string[] {
  const wanted = new Set(ids);
  const out = new Set(ids);
  for (const marks of Object.values(byPage)) {
    const groups = new Set<string>();
    for (const mark of marks) {
      if (wanted.has(mark.id) && mark.stroke.groupId) groups.add(mark.stroke.groupId);
    }
    if (groups.size === 0) continue;
    for (const mark of marks) {
      if (mark.stroke.groupId && groups.has(mark.stroke.groupId)) out.add(mark.id);
    }
  }
  return [...out];
}

/** The other members of `mark`'s group on its page. */
export function groupMates<T extends Mark>(mark: Mark, pageMarks: readonly T[]): T[] {
  const groupId = mark.stroke.groupId;
  if (!groupId) return [];
  return pageMarks.filter((other) => other.id !== mark.id && other.stroke.groupId === groupId);
}

/** True when the picked marks are one whole group: Align has nothing to line up then (Survey). */
export function isOneGroup(strokes: readonly Grouped[]) {
  const groupId = strokes[0]?.groupId;
  return Boolean(groupId) && strokes.length > 1 && strokes.every((stroke) => stroke.groupId === groupId);
}

/** Which of Group / Ungroup the mark menu offers for these picked marks. */
export function groupMenuPlan(strokes: readonly Grouped[]) {
  const unlocked = strokes.filter((stroke) => !stroke.locked);
  const ids = new Set(unlocked.map((stroke) => stroke.groupId ?? ""));
  return {
    // Already one whole group: nothing to join.
    canGroup: unlocked.length >= 2 && !(ids.size === 1 && !ids.has("")),
    canUngroup: unlocked.some((stroke) => stroke.groupId),
  };
}

/** The saved changes for Group (one new id per page) or Ungroup. */
export function groupChanges<T extends { stroke: Grouped }>(
  marks: readonly T[],
  command: "group" | "ungroup",
  pageOf: (mark: T) => string,
  newId: () => string,
): Array<{ annotation: T; stroke: T["stroke"] }> {
  const open = marks.filter((mark) => !mark.stroke.locked);
  if (command === "ungroup") {
    return open.flatMap((annotation) => {
      if (!annotation.stroke.groupId) return [];
      const { groupId: _old, ...stroke } = annotation.stroke;
      void _old;
      return [{ annotation, stroke: stroke as T["stroke"] }];
    });
  }
  const byPage = new Map<string, T[]>();
  for (const mark of open) byPage.set(pageOf(mark), [...(byPage.get(pageOf(mark)) ?? []), mark]);
  const out: Array<{ annotation: T; stroke: T["stroke"] }> = [];
  for (const group of byPage.values()) {
    if (group.length < 2) continue;
    const groupId = newId();
    for (const annotation of group) out.push({ annotation, stroke: { ...annotation.stroke, groupId } });
  }
  return out;
}

/**
 * Copies with fresh group ids: members copied together share a new id, and a
 * lone copied member leaves its group.
 */
export function regroupedCopies<T extends { stroke: Grouped; pageKey: string }>(
  copies: readonly T[],
  newId: () => string,
): T[] {
  const counts = new Map<string, number>();
  for (const copy of copies) {
    const key = copy.stroke.groupId ? `${copy.pageKey}\u0000${copy.stroke.groupId}` : "";
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const fresh = new Map<string, string>();
  return copies.map((copy) => {
    if (!copy.stroke.groupId) return copy;
    const key = `${copy.pageKey}\u0000${copy.stroke.groupId}`;
    const { groupId: _old, ...rest } = copy.stroke;
    void _old;
    if ((counts.get(key) ?? 0) < 2) return { ...copy, stroke: rest as T["stroke"] };
    let groupId = fresh.get(key);
    if (!groupId) {
      groupId = newId();
      fresh.set(key, groupId);
    }
    return { ...copy, stroke: { ...rest, groupId } as T["stroke"] };
  });
}
